// Mercato à l'aveugle : enchères secrètes, résolues tour par tour par le président de la ligue.
import { all, type Db, get, run, tx } from '../db.ts';
import { placeBotBids } from './bots.ts';
import { postSystem } from './feed.ts';
import { journal, SYSTEM } from './journal.ts';
import { notifyMercatoResults } from './inbox.ts';
import { logTransfer, onPlayerReleased } from './transfers.ts';
import { badRequest, notFound } from '../errors.ts';
import { RULES } from '../rules/constants.ts';
import { type LeagueRow, type MemberRow, nowIso, requireMembership, requireOwner } from './leagues.ts';
import { plural } from '../text.ts';

export interface PlayerRow {
  id: number;
  first_name: string;
  last_name: string;
  club: string;
  position: string;
  price: number;
}

export function listPlayers(
  db: Db,
  userId: number,
  leagueId: number,
  f: { position?: string; club?: string; search?: string; available?: boolean },
) {
  requireMembership(db, userId, leagueId);
  const where = ['p.active = 1'];
  const params: (string | number)[] = [leagueId];
  if (f.position) {
    where.push('p.position = ?');
    params.push(f.position);
  }
  if (f.club) {
    where.push('p.club = ?');
    params.push(f.club);
  }
  if (f.search) {
    where.push("(p.first_name || ' ' || p.last_name) LIKE ?");
    params.push(`%${f.search}%`);
  }
  if (f.available) where.push('r.id IS NULL');
  return all<PlayerRow & { photo: string | null; owner_member_id: number | null; owner_team: string | null }>(
    db,
    `SELECT p.id, p.first_name, p.last_name, p.club, p.position, p.price, photo_path(p.photo_file, p.photo_source) AS photo,
            r.member_id AS owner_member_id, m.team_name AS owner_team
       FROM real_players p
       LEFT JOIN league_rosters r ON r.player_id = p.id AND r.league_id = ?
       LEFT JOIN league_members m ON m.id = r.member_id
      WHERE ${where.join(' AND ')}
      ORDER BY p.price DESC, p.last_name LIMIT 600`,
    params,
  );
}

export function listClubs(db: Db): string[] {
  return all<{ club: string }>(db, 'SELECT DISTINCT club FROM real_players WHERE active = 1 ORDER BY club').map((r) => r.club);
}

function pendingTotals(db: Db, member: MemberRow, round: number, excludePlayerId?: number) {
  return get<{ total: number; n: number }>(
    db,
    `SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS n FROM mercato_bids
      WHERE member_id = ? AND round = ? AND status = 'pending' AND player_id <> ?`,
    [member.id, round, excludePlayerId ?? -1],
  )!;
}

function rosterSize(db: Db, memberId: number): number {
  return get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_rosters WHERE member_id = ?', [memberId])!.n;
}

export function mercatoState(db: Db, userId: number, leagueId: number) {
  const { league, member } = requireMembership(db, userId, leagueId);
  const myBids = all(
    db,
    `SELECT b.id, b.player_id, b.amount, b.round, b.status, p.first_name, p.last_name, p.club, p.position, p.price,
            photo_path(p.photo_file, p.photo_source) AS photo
       FROM mercato_bids b JOIN real_players p ON p.id = b.player_id
      WHERE b.member_id = ? AND b.round = ? ORDER BY b.amount DESC`,
    [member.id, league.mercato_round],
  );
  const pending = pendingTotals(db, member, league.mercato_round);
  // Résultats du dernier tour résolu (toutes les enchères sont révélées une fois le tour clôturé).
  const lastRound = league.mercato_round - 1;
  const lastResults =
    lastRound >= 1
      ? all(
          db,
          `SELECT b.amount, b.status, p.first_name, p.last_name, p.position, p.club, m.team_name
             FROM mercato_bids b JOIN real_players p ON p.id = b.player_id JOIN league_members m ON m.id = b.member_id
            WHERE b.league_id = ? AND b.round = ? ORDER BY p.last_name, b.amount DESC`,
          [leagueId, lastRound],
        )
      : [];
  const bidders = all<{ team_name: string; is_bot: number; n: number }>(
    db,
    `SELECT m.team_name, m.is_bot, COUNT(b.id) AS n FROM league_members m
       LEFT JOIN mercato_bids b ON b.member_id = m.id AND b.round = ? AND b.status = 'pending'
      WHERE m.league_id = ? GROUP BY m.id ORDER BY m.joined_at`,
    [league.mercato_round, leagueId],
  );
  return {
    round: league.mercato_round,
    deadline: league.mercato_deadline,
    hours: league.mercato_hours,
    budget: member.budget_remaining,
    committed: pending.total,
    available: member.budget_remaining - pending.total,
    rosterSize: rosterSize(db, member.id),
    maxRoster: RULES.MAX_ROSTER,
    myBids,
    lastRound: lastRound >= 1 ? lastRound : null,
    lastResults,
    bidders, // nombre d'enchères posées par chaque équipe (pas les montants !)
  };
}

export function placeBid(db: Db, userId: number, leagueId: number, playerId: number, amount: number) {
  return tx(db, () => {
    const { league, member } = requireMembership(db, userId, leagueId);
    if (league.status === 'finished') throw badRequest('La saison est terminée');
    const player = get<PlayerRow>(db, 'SELECT * FROM real_players WHERE id = ? AND active = 1', [playerId]);
    if (!player) throw notFound('Joueur introuvable');
    if (get(db, 'SELECT 1 FROM league_rosters WHERE league_id = ? AND player_id = ?', [leagueId, playerId])) {
      throw badRequest('Ce joueur appartient déjà à un manager de la ligue');
    }
    if (!Number.isInteger(amount) || amount < player.price) {
      throw badRequest(`Mise minimale pour ce joueur : ${player.price}`);
    }
    const pending = pendingTotals(db, member, league.mercato_round, playerId);
    if (pending.total + amount > member.budget_remaining) {
      throw badRequest(`Budget insuffisant : il te reste ${member.budget_remaining - pending.total} disponibles`);
    }
    if (rosterSize(db, member.id) + pending.n + 1 > RULES.MAX_ROSTER + 10) {
      throw badRequest('Trop d’enchères en cours par rapport à la taille maximale de ton effectif');
    }
    run(
      db,
      `INSERT INTO mercato_bids (league_id, member_id, player_id, amount, round) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (member_id, player_id, round) DO UPDATE SET amount = excluded.amount, created_at = excluded.created_at`,
      [leagueId, member.id, playerId, amount, league.mercato_round],
    );
    return mercatoState(db, userId, leagueId);
  });
}

export function cancelBid(db: Db, userId: number, leagueId: number, bidId: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const r = run(db, "DELETE FROM mercato_bids WHERE id = ? AND member_id = ? AND status = 'pending'", [bidId, member.id]);
  if (r.changes === 0) throw notFound('Enchère introuvable');
  return mercatoState(db, userId, leagueId);
}

/**
 * Résolution d'un tour : la plus haute enchère gagne (à égalité, la plus ancienne).
 * Une enchère gagnante est annulée si le manager n'a plus le budget ou l'effectif est plein.
 */
export function resolveRound(db: Db, userId: number, leagueId: number) {
  return tx(db, () => {
    const { league } = requireOwner(db, userId, leagueId);
    return resolveRoundUnchecked(db, league);
  });
}

export function resolveRoundUnchecked(db: Db, league: LeagueRow) {
  placeBotBids(db, league);
  const bids = all<{ id: number; member_id: number; player_id: number; amount: number }>(
    db,
    `SELECT id, member_id, player_id, amount FROM mercato_bids
      WHERE league_id = ? AND round = ? AND status = 'pending' ORDER BY amount DESC, created_at ASC, id ASC`,
    [league.id, league.mercato_round],
  );
  const budgets = new Map<number, number>();
  const sizes = new Map<number, number>();
  for (const m of all<{ id: number; budget_remaining: number }>(db, 'SELECT id, budget_remaining FROM league_members WHERE league_id = ?', [league.id])) {
    budgets.set(m.id, m.budget_remaining);
    sizes.set(m.id, rosterSize(db, m.id));
  }
  const taken = new Set<number>();
  const deals: { member_id: number; player_id: number; amount: number }[] = [];
  let won = 0;
  for (const b of bids) {
    const budget = budgets.get(b.member_id) ?? 0;
    const size = sizes.get(b.member_id) ?? 0;
    const owned = get(db, 'SELECT 1 FROM league_rosters WHERE league_id = ? AND player_id = ?', [league.id, b.player_id]);
    if (taken.has(b.player_id) || owned || budget < b.amount || size >= RULES.MAX_ROSTER) {
      run(db, "UPDATE mercato_bids SET status = 'lost' WHERE id = ?", [b.id]);
      continue;
    }
    taken.add(b.player_id);
    budgets.set(b.member_id, budget - b.amount);
    sizes.set(b.member_id, size + 1);
    run(db, "UPDATE mercato_bids SET status = 'won' WHERE id = ?", [b.id]);
    run(db, 'INSERT INTO league_rosters (league_id, member_id, player_id, price) VALUES (?, ?, ?, ?)', [league.id, b.member_id, b.player_id, b.amount]);
    logTransfer(db, { leagueId: league.id, kind: 'auction', playerId: b.player_id, toMemberId: b.member_id, amount: b.amount });
    deals.push(b);
    won++;
  }
  for (const [id, budget] of budgets) run(db, 'UPDATE league_members SET budget_remaining = ? WHERE id = ?', [budget, id]);
  run(db, 'UPDATE leagues SET mercato_round = mercato_round + 1, mercato_deadline = ? WHERE id = ?', [nextDeadline(league.mercato_hours, league.mercato_deadline && league.mercato_deadline <= new Date().toISOString() ? league.mercato_deadline : null), league.id]);
  postSystem(db, league.id, mercatoSummary(db, league.mercato_round, bids.length, deals));
  notifyMercatoResults(db, league.id, league.mercato_round);
  journal(db, { type: 'mercato', actor: SYSTEM, action: `Tour ${league.mercato_round} du mercato clos`, target: `${league.name} (#${league.id})`, details: { enchères: bids.length, transferts: won } });
  return { round: league.mercato_round, bids: bids.length, won };
}

/** Fin du tour suivant quand la ligue a une horloge, sinon rien. Un tour clos à l'échéance garde la même heure. */
export function nextDeadline(hours: number, previous?: string | null, now = Date.now()): string | null {
  if (hours <= 0) return null;
  const step = hours * 3600_000;
  let next = previous ? new Date(previous).getTime() + step : now + step;
  if (previous && next > now + step) next = now + step;
  while (next <= now) next += step;
  return new Date(next).toISOString();
}

function mercatoSummary(db: Db, round: number, bidCount: number, deals: { member_id: number; player_id: number; amount: number }[]) {
  if (deals.length === 0) return `🔨 Tour ${round} du mercato clôturé : aucun transfert (${plural(bidCount, 'enchère')}).`;
  const top = [...deals].sort((a, b) => b.amount - a.amount).slice(0, 5).map((d) => {
    const p = get<{ first_name: string; last_name: string; club: string }>(db, 'SELECT first_name, last_name, club FROM real_players WHERE id = ?', [d.player_id])!;
    const m = get<{ team_name: string }>(db, 'SELECT team_name FROM league_members WHERE id = ?', [d.member_id])!;
    return `• ${m.team_name} s'offre ${p.first_name} ${p.last_name} (${p.club}) pour ${d.amount}`;
  });
  return `🔨 Tour ${round} du mercato clôturé : ${plural(deals.length, 'joueur recruté', 'joueurs recrutés')} sur ${plural(bidCount, 'enchère')}.\nLes plus gros coups :\n${top.join('\n')}`;
}

export function getRoster(db: Db, userId: number, leagueId: number, memberId?: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const target = memberId ?? member.id;
  const owner = get<{ id: number; team_name: string; budget_remaining: number }>(
    db,
    'SELECT id, team_name, budget_remaining FROM league_members WHERE id = ? AND league_id = ?',
    [target, leagueId],
  );
  if (!owner) throw notFound('Équipe introuvable');
  const players = all(
    db,
    `SELECT p.id, p.first_name, p.last_name, p.club, p.position, p.price AS base_price, r.price AS paid, photo_path(p.photo_file, p.photo_source) AS photo
       FROM league_rosters r JOIN real_players p ON p.id = r.player_id
      WHERE r.member_id = ? ORDER BY
        CASE p.position WHEN 'PIL' THEN 1 WHEN 'TAL' THEN 2 WHEN '2L' THEN 3 WHEN '3L' THEN 4 WHEN 'DM' THEN 5
          WHEN 'DO' THEN 6 WHEN 'CEN' THEN 7 WHEN 'AIL' THEN 8 ELSE 9 END, p.last_name`,
    [target],
  );
  return { team: owner, players };
}

/** Libérer un joueur : remboursement de 50 % du prix payé. Interdit pendant une journée en cours. */
export function releasePlayer(db: Db, userId: number, leagueId: number, playerId: number) {
  return tx(db, () => {
    const { member } = requireMembership(db, userId, leagueId);
    const live = get(
      db,
      `SELECT 1 FROM league_fixtures f JOIN gameweeks g ON g.number = f.gameweek
        WHERE f.league_id = ? AND f.status = 'scheduled' AND g.first_kickoff <= ?`,
      [leagueId, nowIso()],
    );
    if (live) throw badRequest('Impossible pendant une journée en cours : attends son calcul');
    const row = get<{ id: number; price: number }>(db, 'SELECT id, price FROM league_rosters WHERE member_id = ? AND player_id = ?', [member.id, playerId]);
    if (!row) throw notFound("Ce joueur n'est pas dans ton effectif");
    const refund = Math.floor(row.price * RULES.RELEASE_REFUND_RATIO);
    run(db, 'DELETE FROM league_rosters WHERE id = ?', [row.id]);
    run(db, 'UPDATE league_members SET budget_remaining = budget_remaining + ? WHERE id = ?', [refund, member.id]);
    onPlayerReleased(db, leagueId, playerId, member.id, refund); // historique + alerte liste de souhaits
    const p = get<{ first_name: string; last_name: string }>(db, 'SELECT first_name, last_name FROM real_players WHERE id = ?', [playerId])!;
    postSystem(db, leagueId, `📤 ${member.team_name} se sépare de ${p.first_name} ${p.last_name}, qui redevient libre.`);
    return { refund };
  });
}
