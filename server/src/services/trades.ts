// Échanges entre managers : joueurs contre joueurs, avec une somme d'argent facultative dans un sens.
// L'échange est proposé, puis accepté / refusé par le destinataire ou annulé par le proposeur.
// À l'acceptation, tout est revérifié puis transféré dans une transaction. Un bot répond tout de suite.
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest, forbidden, notFound } from '../errors.ts';
import { type Position, POSITION_LABELS, RULES } from '../rules/constants.ts';
import { SQUAD } from './draft.ts';
import { postSystem } from './feed.ts';
import { type MemberRow, nowIso, requireMembership } from './leagues.ts';
import { parseSlots } from './lineups.ts';
import { notifyMember } from './notifications.ts';
import { logTransfer } from './transfers.ts';

export const MAX_PLAYERS_PER_SIDE = 10;
export const MAX_PENDING_SENT = 20;
/** Échanges qu'un bot accepte de conclure avec le même manager en 7 jours. */
export const BOT_TRADES_PER_WEEK = 2;

export type TradeStatus = 'pending' | 'accepted' | 'refused' | 'cancelled' | 'expired';

interface TradeRow {
  id: number;
  league_id: number;
  from_member_id: number;
  to_member_id: number;
  cash: number;
  message: string | null;
  status: TradeStatus;
  created_at: string;
  resolved_at: string | null;
}

export interface TradeProposal {
  toMemberId: number;
  /** Mes joueurs cédés. */
  offeredPlayerIds: number[];
  /** Ses joueurs demandés. */
  requestedPlayerIds: number[];
  /** > 0 : je verse cette somme ; < 0 : je demande cette somme. */
  cash: number;
  message?: string;
}

/** Même règle que la libération : pas de mouvement entre le 1er coup d'envoi et le calcul d'une journée. */
function roundInProgress(db: Db, leagueId: number): boolean {
  return !!get(
    db,
    `SELECT 1 FROM league_fixtures f JOIN gameweeks g ON g.number = f.gameweek
      WHERE f.league_id = ? AND f.status = 'scheduled' AND g.first_kickoff <= ?`,
    [leagueId, nowIso()],
  );
}

function pendingBidTotal(db: Db, memberId: number, round: number): number {
  return get<{ t: number }>(db, "SELECT COALESCE(SUM(amount), 0) AS t FROM mercato_bids WHERE member_id = ? AND round = ? AND status = 'pending'", [memberId, round])!.t;
}

function rosterSize(db: Db, memberId: number): number {
  return get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_rosters WHERE member_id = ?', [memberId])!.n;
}

function playerLabel(db: Db, id: number): string {
  const p = get<{ first_name: string; last_name: string }>(db, 'SELECT first_name, last_name FROM real_players WHERE id = ?', [id]);
  return p ? `${p.first_name} ${p.last_name}` : `#${id}`;
}

/**
 * Vérifie qu'un échange est réalisable dans l'état actuel. Renvoie un message d'erreur, ou null si tout va bien.
 * (Propriétaires, effectifs maximum, budgets.)
 */
function checkTrade(
  db: Db,
  leagueId: number,
  round: number,
  from: { id: number; budget_remaining: number },
  to: { id: number; budget_remaining: number },
  players: { player_id: number; from_member_id: number }[],
  cash: number,
): string | null {
  for (const p of players) {
    const owner = get<{ member_id: number }>(db, 'SELECT member_id FROM league_rosters WHERE league_id = ? AND player_id = ?', [leagueId, p.player_id]);
    if (!owner || owner.member_id !== p.from_member_id) return `${playerLabel(db, p.player_id)} n'est pas (ou plus) dans l'effectif prévu`;
  }
  const outFrom = players.filter((p) => p.from_member_id === from.id).length;
  const outTo = players.length - outFrom;
  if (rosterSize(db, from.id) - outFrom + outTo > RULES.MAX_ROSTER) return `L'effectif du proposeur dépasserait ${RULES.MAX_ROSTER} joueurs`;
  if (rosterSize(db, to.id) - outTo + outFrom > RULES.MAX_ROSTER) return `L'effectif du destinataire dépasserait ${RULES.MAX_ROSTER} joueurs`;
  if (cash > 0 && from.budget_remaining - pendingBidTotal(db, from.id, round) < cash) return 'Budget insuffisant chez le proposeur (enchères en cours comprises)';
  if (cash < 0 && to.budget_remaining - pendingBidTotal(db, to.id, round) < -cash) return 'Budget insuffisant chez le destinataire (enchères en cours comprises)';
  return null;
}

function tradePlayers(db: Db, tradeId: number) {
  return all<{ player_id: number; from_member_id: number }>(db, 'SELECT player_id, from_member_id FROM trade_offer_players WHERE trade_id = ?', [tradeId]);
}

interface TradedPlayer {
  position: Position;
  price: number;
  last_name: string;
  unavailable: number;
}

/** Valeur d'un lot : le meilleur joueur compte plein, les suivants de moins en moins (trois remplaçants ne font pas une star). */
const lotValue = (values: number[]) => [...values].sort((a, b) => b - a).reduce((sum, v, i) => sum + v * ([1, 0.65, 0.45, 0.3][i] ?? 0.2), 0);

/** Ce que répond un bot : il veut y gagner un peu, sans se dégarnir à un poste. */
function botAnswer(db: Db, manager: MemberRow, bot: MemberRow, given: number[], received: number[], cash: number): { ok: boolean; reply: string } {
  const deals = get<{ n: number }>(
    db,
    "SELECT COUNT(*) AS n FROM trade_offers WHERE from_member_id = ? AND to_member_id = ? AND status = 'accepted' AND resolved_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days')",
    [manager.id, bot.id],
  )!.n;
  if (deals >= BOT_TRADES_PER_WEEK) return { ok: false, reply: 'On a déjà fait affaire cette semaine, laisse-moi souffler. Repasse dans quelques jours.' };
  const load = (ids: number[]) =>
    ids.length ? all<TradedPlayer>(db, `SELECT position, price, last_name, unavailable FROM real_players WHERE id IN (${ids.map(() => '?').join(',')})`, ids) : [];
  const out = load(given);
  const into = load(received);
  const squad = new Map(
    all<{ position: Position; n: number }>(db, 'SELECT p.position, COUNT(*) AS n FROM league_rosters r JOIN real_players p ON p.id = r.player_id WHERE r.member_id = ? GROUP BY p.position', [bot.id]).map((r) => [r.position, r.n]),
  );
  const at = (list: TradedPlayer[], position: Position) => list.filter((p) => p.position === position).length;
  const after = (position: Position) => (squad.get(position) ?? 0) - at(out, position) + at(into, position);
  for (const { position } of out) {
    if (after(position) < SQUAD[position].starters) return { ok: false, reply: `Impossible, je n’aurais plus assez de monde au poste suivant : ${POSITION_LABELS[position].toLowerCase()}.` };
  }
  // Un blessé, ou un joueur de trop à son poste, l'intéresse moins.
  const wanted = into.map((p) => p.price * (p.unavailable ? 0.4 : 1) * (after(p.position) > SQUAD[p.position].starters + SQUAD[p.position].bench + 1 ? 0.6 : 1));
  const balance = lotValue(wanted) + (cash > 0 ? cash * 0.9 : cash) - lotValue(out.map((p) => p.price)) * 1.05;
  if (balance >= 0) return { ok: true, reply: 'Topé là ! Au plaisir de refaire affaire.' };
  const missing = Math.ceil(-balance / 0.9);
  const best = out.sort((a, b) => b.price - a.price)[0];
  if (cash >= 0 && missing <= 40) return { ok: false, reply: `On n’est pas loin… Ajoute environ ${missing} de budget et on tope.` };
  return { ok: false, reply: best ? `${best.last_name} vaut bien mieux que ça. Fais un effort !` : 'Trop cher pour moi. Baisse ton prix !' };
}

export function proposeTrade(db: Db, userId: number, leagueId: number, p: TradeProposal) {
  return tx(db, () => {
    const { league, member } = requireMembership(db, userId, leagueId);
    if (league.status === 'finished') throw badRequest('La saison est terminée : plus d’échanges possibles');
    if (p.toMemberId === member.id) throw badRequest('Tu ne peux pas échanger avec toi-même 😅');
    const to = get<MemberRow>(db, 'SELECT * FROM league_members WHERE id = ? AND league_id = ?', [p.toMemberId, leagueId]);
    if (!to) throw notFound('Équipe introuvable dans cette ligue');
    const bot = to.user_id === null;
    if (bot && roundInProgress(db, leagueId)) throw badRequest('Impossible pendant une journée en cours : attends son calcul');
    const offered = [...new Set(p.offeredPlayerIds)];
    const requested = [...new Set(p.requestedPlayerIds)];
    if (offered.length !== p.offeredPlayerIds.length || requested.length !== p.requestedPlayerIds.length) throw badRequest('Un joueur apparaît deux fois');
    if (offered.length + requested.length === 0) throw badRequest('Un échange doit contenir au moins un joueur');
    if (offered.length > MAX_PLAYERS_PER_SIDE || requested.length > MAX_PLAYERS_PER_SIDE) throw badRequest(`${MAX_PLAYERS_PER_SIDE} joueurs maximum de chaque côté`);
    if (!Number.isInteger(p.cash)) throw badRequest('Somme invalide');
    const sent = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM trade_offers WHERE from_member_id = ? AND status = 'pending'", [member.id])!.n;
    if (sent >= MAX_PENDING_SENT) throw badRequest('Trop d’offres en attente : annules-en quelques-unes');
    const players = [
      ...offered.map((id) => ({ player_id: id, from_member_id: member.id })),
      ...requested.map((id) => ({ player_id: id, from_member_id: to.id })),
    ];
    const err = checkTrade(db, leagueId, league.mercato_round, member, to, players, p.cash);
    if (err) throw badRequest(err);
    const tradeId = run(db, 'INSERT INTO trade_offers (league_id, from_member_id, to_member_id, cash, message) VALUES (?, ?, ?, ?, ?)', [
      leagueId,
      member.id,
      to.id,
      p.cash,
      p.message?.trim() || null,
    ]).lastId;
    for (const pl of players) {
      run(db, 'INSERT INTO trade_offer_players (trade_id, player_id, from_member_id) VALUES (?, ?, ?)', [tradeId, pl.player_id, pl.from_member_id]);
    }
    if (bot) {
      const { ok, reply } = botAnswer(db, member, to, requested, offered, p.cash);
      if (ok) conclude(db, get<TradeRow>(db, 'SELECT * FROM trade_offers WHERE id = ?', [tradeId])!, member, to, players);
      else run(db, "UPDATE trade_offers SET status = 'refused', resolved_at = ? WHERE id = ?", [nowIso(), tradeId]);
      return { ...getTrade(db, leagueId, tradeId, member.id), reply };
    }
    notifyMember(db, to.id, {
      leagueId,
      kind: 'trade_offer',
      title: `🤝 ${member.team_name} te propose un échange`,
      body: describeTrade(db, tradeId, to.id),
      link: `/league/${leagueId}?tab=mercato`,
    });
    return getTrade(db, leagueId, tradeId, member.id);
  });
}

/** Résumé d'un échange vu par un manager : « Tu reçois … contre … ». */
function describeTrade(db: Db, tradeId: number, viewerMemberId: number): string {
  const t = get<TradeRow>(db, 'SELECT * FROM trade_offers WHERE id = ?', [tradeId])!;
  const pls = tradePlayers(db, tradeId);
  const receive = pls.filter((p) => p.from_member_id !== viewerMemberId).map((p) => playerLabel(db, p.player_id));
  const give = pls.filter((p) => p.from_member_id === viewerMemberId).map((p) => playerLabel(db, p.player_id));
  const viewerIsFrom = t.from_member_id === viewerMemberId;
  const cashIn = viewerIsFrom ? -t.cash : t.cash;
  if (cashIn > 0) receive.push(`${cashIn} de budget`);
  if (cashIn < 0) give.push(`${-cashIn} de budget`);
  return `Tu reçois : ${receive.join(', ') || 'rien'} • Tu donnes : ${give.join(', ') || 'rien'}`;
}

export function respondTrade(db: Db, userId: number, leagueId: number, tradeId: number, action: 'accept' | 'refuse' | 'cancel') {
  return tx(db, () => {
    const { league, member } = requireMembership(db, userId, leagueId);
    const t = get<TradeRow>(db, 'SELECT * FROM trade_offers WHERE id = ? AND league_id = ?', [tradeId, leagueId]);
    if (!t) throw notFound('Échange introuvable');
    if (t.status !== 'pending') throw badRequest('Cet échange n’est plus en attente');
    if (action === 'cancel') {
      if (t.from_member_id !== member.id) throw forbidden('Seul le proposeur peut annuler cette offre');
      run(db, "UPDATE trade_offers SET status = 'cancelled', resolved_at = ? WHERE id = ?", [nowIso(), t.id]);
      return getTrade(db, leagueId, t.id, member.id);
    }
    if (t.to_member_id !== member.id) throw forbidden('Seul le destinataire peut répondre à cette offre');
    if (action === 'refuse') {
      run(db, "UPDATE trade_offers SET status = 'refused', resolved_at = ? WHERE id = ?", [nowIso(), t.id]);
      notifyMember(db, t.from_member_id, {
        leagueId,
        kind: 'trade_refused',
        title: `❌ ${member.team_name} a refusé ton offre d'échange`,
        body: describeTrade(db, t.id, t.from_member_id),
        link: `/league/${leagueId}?tab=mercato`,
      });
      return getTrade(db, leagueId, t.id, member.id);
    }

    // --- Acceptation ---
    if (league.status === 'finished') throw badRequest('La saison est terminée : plus d’échanges possibles');
    if (roundInProgress(db, leagueId)) throw badRequest('Impossible pendant une journée en cours : attends son calcul');
    const from = get<MemberRow>(db, 'SELECT * FROM league_members WHERE id = ?', [t.from_member_id])!;
    const to = member;
    const players = tradePlayers(db, t.id);
    const err = checkTrade(db, leagueId, league.mercato_round, from, to, players, t.cash);
    if (err) throw badRequest(`Échange impossible : ${err}`);
    conclude(db, t, from, to, players);
    notifyMember(db, from.id, {
      leagueId,
      kind: 'trade_accepted',
      title: `✅ ${to.team_name} a accepté ton échange !`,
      body: describeTrade(db, t.id, from.id),
      link: `/league/${leagueId}?tab=mercato`,
    });
    return getTrade(db, leagueId, t.id, member.id);
  });
}

/** Fait passer les joueurs et l'argent d'une équipe à l'autre (échange déjà vérifié). */
function conclude(db: Db, t: TradeRow, from: MemberRow, to: MemberRow, players: { player_id: number; from_member_id: number }[]) {
  const leagueId = t.league_id;
  for (const p of players) {
    const dest = p.from_member_id === from.id ? to.id : from.id;
    // Le prix payé à l'origine suit le joueur (il sert au remboursement en cas de libération).
    run(db, 'UPDATE league_rosters SET member_id = ?, acquired_at = ? WHERE league_id = ? AND player_id = ?', [dest, nowIso(), leagueId, p.player_id]);
    logTransfer(db, { leagueId, kind: 'trade', playerId: p.player_id, fromMemberId: p.from_member_id, toMemberId: dest, tradeId: t.id });
  }
  if (t.cash !== 0) {
    const payer = t.cash > 0 ? from.id : to.id;
    const payee = t.cash > 0 ? to.id : from.id;
    const amount = Math.abs(t.cash);
    run(db, 'UPDATE league_members SET budget_remaining = budget_remaining - ? WHERE id = ?', [amount, payer]);
    run(db, 'UPDATE league_members SET budget_remaining = budget_remaining + ? WHERE id = ?', [amount, payee]);
    logTransfer(db, { leagueId, kind: 'trade', fromMemberId: payer, toMemberId: payee, amount, tradeId: t.id });
  }
  const ids = players.map((p) => p.player_id);
  removeFromOpenLineups(db, [from.id, to.id], ids);
  run(db, "UPDATE trade_offers SET status = 'accepted', resolved_at = ? WHERE id = ?", [nowIso(), t.id]);
  // Les autres offres en attente qui portent sur ces joueurs deviennent caduques.
  if (ids.length) {
    run(
      db,
      `UPDATE trade_offers SET status = 'expired', resolved_at = ?
        WHERE league_id = ? AND status = 'pending' AND id <> ?
          AND id IN (SELECT trade_id FROM trade_offer_players WHERE player_id IN (${ids.map(() => '?').join(',')}))`,
      [nowIso(), leagueId, t.id, ...ids],
    );
  }
  postSystem(db, leagueId, tradeAnnouncement(db, from, to, players, t.cash));
}

function tradeAnnouncement(db: Db, from: MemberRow, to: MemberRow, players: { player_id: number; from_member_id: number }[], cash: number) {
  const side = (m: MemberRow, cashOut: number) => {
    const names = players.filter((p) => p.from_member_id === m.id).map((p) => playerLabel(db, p.player_id));
    if (cashOut > 0) names.push(`${cashOut} de budget`);
    return names.join(', ') || 'rien';
  };
  return `🤝 Échange conclu ! ${from.team_name} envoie ${side(from, cash)} à ${to.team_name}, qui cède en retour ${side(to, -cash)}.`;
}

/** Retire les joueurs échangés des compos enregistrées pour les journées pas encore commencées. */
function removeFromOpenLineups(db: Db, memberIds: number[], playerIds: number[]) {
  const moved = new Set(playerIds);
  const rows = all<{ id: number; slots: string }>(
    db,
    `SELECT l.id, l.slots FROM weekly_lineups l JOIN gameweeks g ON g.number = l.gameweek
      WHERE l.member_id IN (${memberIds.map(() => '?').join(',')}) AND g.first_kickoff > ?`,
    [...memberIds, nowIso()],
  );
  for (const r of rows) {
    const slots = parseSlots(r.slots);
    let changed = false;
    for (const [k, v] of Object.entries(slots)) {
      if (v !== null && moved.has(v)) {
        slots[k] = null;
        changed = true;
      }
    }
    if (changed) run(db, 'UPDATE weekly_lineups SET slots = ? WHERE id = ?', [JSON.stringify(slots), r.id]);
  }
}

// ---------- Lecture ----------

function enrich(db: Db, t: TradeRow, viewerMemberId: number) {
  const teams = new Map(
    all<{ id: number; team_name: string }>(db, 'SELECT id, team_name FROM league_members WHERE id IN (?, ?)', [t.from_member_id, t.to_member_id]).map((m) => [m.id, m.team_name]),
  );
  const players = all<{ player_id: number; from_member_id: number; first_name: string; last_name: string; club: string; position: string; price: number }>(
    db,
    `SELECT tp.player_id, tp.from_member_id, p.first_name, p.last_name, p.club, p.position, p.price
       FROM trade_offer_players tp JOIN real_players p ON p.id = tp.player_id WHERE tp.trade_id = ? ORDER BY p.last_name`,
    [t.id],
  );
  let problem: string | null = null;
  if (t.status === 'pending') {
    const league = get<{ mercato_round: number }>(db, 'SELECT mercato_round FROM leagues WHERE id = ?', [t.league_id])!;
    const from = get<MemberRow>(db, 'SELECT * FROM league_members WHERE id = ?', [t.from_member_id])!;
    const to = get<MemberRow>(db, 'SELECT * FROM league_members WHERE id = ?', [t.to_member_id])!;
    problem = checkTrade(db, t.league_id, league.mercato_round, from, to, players, t.cash);
  }
  return {
    id: t.id,
    status: t.status,
    created_at: t.created_at,
    resolved_at: t.resolved_at,
    message: t.message,
    cash: t.cash,
    from: { member_id: t.from_member_id, team_name: teams.get(t.from_member_id) ?? '?' },
    to: { member_id: t.to_member_id, team_name: teams.get(t.to_member_id) ?? '?' },
    /** Joueurs cédés par le proposeur. */
    offered: players.filter((p) => p.from_member_id === t.from_member_id),
    /** Joueurs cédés par le destinataire. */
    requested: players.filter((p) => p.from_member_id === t.to_member_id),
    mine: t.from_member_id === viewerMemberId,
    /** Raison pour laquelle l'échange ne pourrait pas être conclu maintenant (null = réalisable). */
    problem,
  };
}

export type TradeView = ReturnType<typeof enrich>;

function getTrade(db: Db, leagueId: number, tradeId: number, viewerMemberId: number) {
  const t = get<TradeRow>(db, 'SELECT * FROM trade_offers WHERE id = ? AND league_id = ?', [tradeId, leagueId]);
  if (!t) throw notFound('Échange introuvable');
  return enrich(db, t, viewerMemberId);
}

export function listTrades(db: Db, userId: number, leagueId: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const mine = all<TradeRow>(
    db,
    `SELECT * FROM trade_offers WHERE league_id = ? AND (from_member_id = ? OR to_member_id = ?)
      ORDER BY CASE status WHEN 'pending' THEN 0 ELSE 1 END, id DESC LIMIT 60`,
    [leagueId, member.id, member.id],
  ).map((t) => enrich(db, t, member.id));
  return {
    locked: roundInProgress(db, leagueId),
    received: mine.filter((t) => t.status === 'pending' && t.to.member_id === member.id),
    sent: mine.filter((t) => t.status === 'pending' && t.from.member_id === member.id),
    history: mine.filter((t) => t.status !== 'pending').slice(0, 20),
  };
}
