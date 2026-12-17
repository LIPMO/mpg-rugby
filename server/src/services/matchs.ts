// Compo & matchs (v0.4) : modèles de compo, avertissements, face-à-face, statut adverse,
// feuille de match détaillée et réactions emoji. Aucune règle de score ici : on relit
// le résultat déjà calculé (league_fixtures.details) sans le recalculer.
import { all, type Db, get, run } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { ALL_SLOTS, BENCH_SLOTS, type Card, CARD_INFO, lineOfPosition, lineOfSlot, type Position, RULES, SLOT_POSITIONS, STARTER_SLOTS } from '../rules/constants.ts';
import type { MatchResult, PlayerLine, TeamResult } from '../rules/scoring.ts';
import { getGameweek, isLocked, requireMembership } from './leagues.ts';
import type { Slots } from './lineups.ts';

export const MAX_TEMPLATES = 5;
export const REACTIONS = ['🔥', '😂', '😱', '👏', '🍺'] as const;
export type Reaction = (typeof REACTIONS)[number];

// ---------------------------------------------------------------------------
// Modèles de compo (par manager, 5 maximum)
// ---------------------------------------------------------------------------

interface TemplateRow {
  id: number;
  member_id: number;
  name: string;
  slots: string;
  updated_at: string;
}

function ownedIds(db: Db, memberId: number): Set<number> {
  return new Set(all<{ player_id: number }>(db, 'SELECT player_id FROM league_rosters WHERE member_id = ?', [memberId]).map((r) => r.player_id));
}

function parse(json: string): Slots {
  try {
    return JSON.parse(json) as Slots;
  } catch {
    return {};
  }
}

export function listTemplates(db: Db, userId: number, leagueId: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const owned = ownedIds(db, member.id);
  return all<TemplateRow>(db, 'SELECT * FROM lineup_templates WHERE member_id = ? ORDER BY updated_at DESC, id DESC', [member.id]).map((t) => {
    const raw = parse(t.slots);
    // Un joueur parti depuis l'enregistrement du modèle laisse sa place vide au chargement.
    const slots: Slots = {};
    let missing = 0;
    for (const [k, v] of Object.entries(raw)) {
      if (v && owned.has(v)) slots[k] = v;
      else if (v) missing++;
    }
    return { id: t.id, name: t.name, slots, missing, updated_at: t.updated_at };
  });
}

export function saveTemplate(db: Db, userId: number, leagueId: number, name: string, slots: Slots) {
  const { member } = requireMembership(db, userId, leagueId);
  const owned = ownedIds(db, member.id);
  const clean: Slots = {};
  const seen = new Set<number>();
  for (const [key, value] of Object.entries(slots)) {
    const slot = Number(key);
    if (!ALL_SLOTS.includes(slot)) throw badRequest(`Numéro invalide : ${key}`);
    if (!value) continue;
    if (!owned.has(value)) throw badRequest("Un joueur du modèle n'est pas dans ton effectif");
    if (seen.has(value)) throw badRequest('Un joueur ne peut occuper qu’un seul poste');
    seen.add(value);
    clean[String(slot)] = value;
  }
  const existing = get<{ id: number }>(db, 'SELECT id FROM lineup_templates WHERE member_id = ? AND name = ?', [member.id, name]);
  if (existing) {
    run(db, "UPDATE lineup_templates SET slots = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?", [JSON.stringify(clean), existing.id]);
  } else {
    const n = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM lineup_templates WHERE member_id = ?', [member.id])!.n;
    if (n >= MAX_TEMPLATES) throw badRequest(`${MAX_TEMPLATES} modèles maximum : supprimes-en un d’abord`);
    run(db, 'INSERT INTO lineup_templates (member_id, name, slots) VALUES (?, ?, ?)', [member.id, name, JSON.stringify(clean)]);
  }
  return listTemplates(db, userId, leagueId);
}

export function deleteTemplate(db: Db, userId: number, leagueId: number, templateId: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const r = run(db, 'DELETE FROM lineup_templates WHERE id = ? AND member_id = ?', [templateId, member.id]);
  if (r.changes === 0) throw notFound('Modèle introuvable');
  return listTemplates(db, userId, leagueId);
}

// ---------------------------------------------------------------------------
// Joueurs indisponibles (colonne ajoutée par l'admin ; tolérée si absente)
// ---------------------------------------------------------------------------

function hasColumn(db: Db, table: string, column: string): boolean {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === column);
}

/** Joueurs de l'effectif marqués indisponibles : id → motif (ou chaîne vide). */
function unavailableInRoster(db: Db, memberId: number): Map<number, string> {
  if (!hasColumn(db, 'real_players', 'unavailable')) return new Map();
  const rows = all<{ id: number; unavailable: unknown }>(
    db,
    'SELECT p.id, p.unavailable FROM league_rosters r JOIN real_players p ON p.id = r.player_id WHERE r.member_id = ?',
    [memberId],
  );
  const out = new Map<number, string>();
  for (const r of rows) {
    const v = r.unavailable;
    if (v === null || v === undefined || v === 0 || v === '' || v === '0') continue;
    out.set(r.id, typeof v === 'string' && v !== '1' ? v : '');
  }
  return out;
}

// ---------------------------------------------------------------------------
// Avertissements de compo
// ---------------------------------------------------------------------------

export interface LineupWarning {
  code: 'empty_slots' | 'bench_incomplete' | 'unavailable' | 'bench_forwards' | 'bench_backs';
  message: string;
}

const isForward = (p: Position) => lineOfPosition(p) === 'AV';

/** Fonction pure : avertissements (non bloquants) sur une compo. */
export function computeWarnings(slots: Slots, positions: Map<number, { position: Position; name: string }>, unavailable: Map<number, string>): LineupWarning[] {
  const warnings: LineupWarning[] = [];
  const at = (s: number) => {
    const id = slots[String(s)];
    return id && positions.has(id) ? id : null;
  };
  const empty = STARTER_SLOTS.filter((s) => !at(s));
  if (empty.length) {
    warnings.push({
      code: 'empty_slots',
      message: `${empty.length} poste${empty.length > 1 ? 's' : ''} vide${empty.length > 1 ? 's' : ''} dans ton XV (n°${empty.join(', ')}) : chaque trou compte ${String(RULES.ABSENT_RATING).replace('.', ',')} en défense.`,
    });
  }
  const bench = BENCH_SLOTS.map(at).filter((id): id is number => id !== null);
  if (bench.length < BENCH_SLOTS.length) {
    warnings.push({ code: 'bench_incomplete', message: `Banc incomplet : ${bench.length}/${BENCH_SLOTS.length} remplaçants.` });
  }
  const unav = ALL_SLOTS.map(at).filter((id): id is number => id !== null && unavailable.has(id));
  if (unav.length) {
    const names = unav.map((id) => {
      const reason = unavailable.get(id);
      return `${positions.get(id)!.name}${reason ? ` (${reason})` : ''}`;
    });
    warnings.push({ code: 'unavailable', message: `Marqué${unav.length > 1 ? 's' : ''} indisponible${unav.length > 1 ? 's' : ''} : ${names.join(', ')}.` });
  }
  // Les remplacements automatiques se font ligne pour ligne (avant ↔ avant, trois-quarts ↔ trois-quarts).
  const benchForwards = bench.filter((id) => isForward(positions.get(id)!.position)).length;
  const benchBacks = bench.length - benchForwards;
  {
    if (benchForwards < 3) {
      warnings.push({
        code: 'bench_forwards',
        message: `Seulement ${benchForwards} avant${benchForwards > 1 ? 's' : ''} sur le banc : un avant absent ou mal noté ne pourra être remplacé que par un avant (3 conseillés).`,
      });
    }
    if (benchBacks < 2) {
      warnings.push({
        code: 'bench_backs',
        message: `Seulement ${benchBacks} trois-quarts sur le banc : prévois-en au moins 2 pour couvrir les remplacements auto.`,
      });
    }
  }
  return warnings;
}

export function checkLineup(db: Db, userId: number, leagueId: number, slots: Slots) {
  const { member } = requireMembership(db, userId, leagueId);
  const positions = new Map(
    all<{ id: number; position: Position; first_name: string; last_name: string }>(
      db,
      'SELECT p.id, p.position, p.first_name, p.last_name FROM league_rosters r JOIN real_players p ON p.id = r.player_id WHERE r.member_id = ?',
      [member.id],
    ).map((p) => [p.id, { position: p.position, name: `${p.first_name} ${p.last_name}` }]),
  );
  // On ignore ici les joueurs hors effectif ou mal placés : l'enregistrement les refusera de toute façon.
  const usable: Slots = {};
  for (const [k, v] of Object.entries(slots)) {
    const s = Number(k);
    if (!v || !ALL_SLOTS.includes(s) || !positions.has(v)) continue;
    if (s <= 15 && !SLOT_POSITIONS[s].includes(positions.get(v)!.position)) continue;
    usable[k] = v;
  }
  return { warnings: computeWarnings(usable, positions, unavailableInRoster(db, member.id)) };
}

// ---------------------------------------------------------------------------
// Face-à-face
// ---------------------------------------------------------------------------

export interface HeadToHead {
  /** Bilan du point de vue de `team` */
  team: string;
  opponent: string;
  wins: number;
  draws: number;
  losses: number;
  matches: { fixture_id: number; gameweek: number; round: number; for: number; against: number; result: 'V' | 'N' | 'D' }[];
}

export function headToHead(db: Db, leagueId: number, memberId: number, opponentId: number, excludeFixtureId?: number): HeadToHead {
  const names = (id: number) => get<{ team_name: string }>(db, 'SELECT team_name FROM league_members WHERE id = ?', [id])?.team_name ?? 'Équipe supprimée';
  const rows = all<{ id: number; gameweek: number; round: number; home_member_id: number; home_score: number; away_score: number }>(
    db,
    `SELECT id, gameweek, round, home_member_id, home_score, away_score FROM league_fixtures
      WHERE league_id = ? AND status = 'played' AND id <> ?
        AND ((home_member_id = ? AND away_member_id = ?) OR (home_member_id = ? AND away_member_id = ?))
      ORDER BY round DESC`,
    [leagueId, excludeFixtureId ?? -1, memberId, opponentId, opponentId, memberId],
  );
  const h: HeadToHead = { team: names(memberId), opponent: names(opponentId), wins: 0, draws: 0, losses: 0, matches: [] };
  for (const r of rows) {
    const mine = r.home_member_id === memberId;
    const f = mine ? r.home_score : r.away_score;
    const a = mine ? r.away_score : r.home_score;
    const result = f > a ? 'V' : f < a ? 'D' : 'N';
    if (result === 'V') h.wins++;
    else if (result === 'D') h.losses++;
    else h.draws++;
    h.matches.push({ fixture_id: r.id, gameweek: r.gameweek, round: r.round, for: f, against: a, result });
  }
  return h;
}

function lineupSaved(db: Db, memberId: number | null, gameweek: number): boolean {
  if (!memberId) return false;
  return !!get(db, 'SELECT 1 AS x FROM weekly_lineups WHERE member_id = ? AND gameweek = ?', [memberId, gameweek]);
}

// ---------------------------------------------------------------------------
// Infos de l'écran compo : verrouillage, indisponibles, adversaire (sans révéler sa compo), face-à-face
// ---------------------------------------------------------------------------

export function lineupInsights(db: Db, userId: number, leagueId: number, gameweek: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const gw = getGameweek(db, gameweek);
  if (!gw) throw notFound('Journée introuvable');
  const unav = unavailableInRoster(db, member.id);
  const fixture = get<{ id: number; home_member_id: number | null; away_member_id: number | null }>(
    db,
    'SELECT id, home_member_id, away_member_id FROM league_fixtures WHERE league_id = ? AND gameweek = ? AND (home_member_id = ? OR away_member_id = ?)',
    [leagueId, gameweek, member.id, member.id],
  );
  const opponentId = fixture ? (fixture.home_member_id === member.id ? fixture.away_member_id : fixture.home_member_id) : null;
  const opponent = opponentId
    ? {
        member_id: opponentId,
        team: get<{ team_name: string }>(db, 'SELECT team_name FROM league_members WHERE id = ?', [opponentId])?.team_name ?? 'Équipe supprimée',
        // Seulement « enregistrée ou pas » : ni joueurs, ni carte.
        lineupSaved: lineupSaved(db, opponentId, gameweek),
      }
    : null;
  return {
    gameweek: gw.number,
    lockAt: gw.first_kickoff,
    locked: isLocked(gw),
    serverNow: new Date().toISOString(),
    unavailable: [...unav.entries()].map(([id, reason]) => ({ id, reason: reason || null })),
    fixtureId: fixture?.id ?? null,
    opponent,
    headToHead: opponentId ? headToHead(db, leagueId, member.id, opponentId, fixture?.id) : null,
  };
}

// ---------------------------------------------------------------------------
// Feuille de match : compléments (statut des compos, face-à-face, récit, réactions)
// ---------------------------------------------------------------------------

interface FixtureRow {
  id: number;
  league_id: number;
  gameweek: number;
  status: 'scheduled' | 'played';
  home_member_id: number | null;
  away_member_id: number | null;
  details: string | null;
}

function loadFixture(db: Db, leagueId: number, fixtureId: number): FixtureRow {
  const f = get<FixtureRow>(db, 'SELECT id, league_id, gameweek, status, home_member_id, away_member_id, details FROM league_fixtures WHERE id = ? AND league_id = ?', [fixtureId, leagueId]);
  if (!f) throw notFound('Match introuvable');
  return f;
}

type Side = 'home' | 'away';
const other = (s: Side): Side => (s === 'home' ? 'away' : 'home');
const fmt = (n: number) => String(n).replace('.', ',');

/** Récit d'un match calculé, à partir du résultat stocké (aucun recalcul du score). */
export function matchStory(db: Db, gameweek: number, result: MatchResult) {
  const names = new Map<number, string>();
  const nameOf = (id: number | null | undefined) => {
    if (!id) return '— vide —';
    if (!names.has(id)) {
      const p = get<{ first_name: string; last_name: string }>(db, 'SELECT first_name, last_name FROM real_players WHERE id = ?', [id]);
      names.set(id, p ? `${p.first_name} ${p.last_name}` : 'Joueur inconnu');
    }
    return names.get(id)!;
  };
  const ratingOf = (id: number | null | undefined) => {
    if (!id) return null;
    const s = get<{ minutes: number; rating: number }>(db, 'SELECT minutes, rating FROM real_match_stats WHERE player_id = ? AND gameweek = ?', [id, gameweek]);
    return s && s.minutes > 0 ? s.rating : null;
  };

  const substitutions: { side: Side; slot: number; out: string; in: string; reason: 'absent' | 'note'; outRating: number | null; inRating: number | null; text: string }[] = [];
  const virtualTries: { side: Side; slot: number; name: string; rating: number; opponentDefense: number; text: string }[] = [];
  const cards: { side: Side; card: Card | null; cancelled: boolean; text: string }[] = [];
  let motm: { side: Side; slot: number; playerId: number | null; name: string; points: number; rating: number | null } | null = null;

  for (const side of ['home', 'away'] as const) {
    const team: TeamResult = result[side];
    const opp: TeamResult = result[other(side)];
    const threshold = team.cardPlayed === 'coaching_50' ? RULES.SUB_THRESHOLD_COACHING : RULES.SUB_THRESHOLD;
    for (const p of team.players as (PlayerLine & { replacedPlayerId?: number | null })[]) {
      if (p.substitute && p.replacedReason) {
        const outRating = ratingOf(p.replacedPlayerId);
        const outName = p.replacedPlayerId ? nameOf(p.replacedPlayerId) : 'Poste vide';
        const why =
          p.replacedReason === 'absent'
            ? p.replacedPlayerId
              ? `${outName} n'a pas joué ce week-end`
              : 'le poste était vide'
            : `${outName} a pris ${outRating !== null ? fmt(outRating) : '?'}, sous le seuil de ${fmt(threshold)}`;
        substitutions.push({
          side, slot: p.slot, out: outName, in: p.name, reason: p.replacedReason, outRating, inRating: p.baseRating,
          text: `N°${p.slot} : ${p.name} entre (${p.baseRating !== null ? fmt(p.baseRating) : '?'}) car ${why}.`,
        });
      }
      if (p.virtualTry && p.rating !== null) {
        const def = opp.defenseAverage[lineOfSlot(p.slot)];
        virtualTries.push({
          side, slot: p.slot, name: p.name, rating: p.rating, opponentDefense: def,
          text: `${p.name} : note ${fmt(p.rating)} ≥ ${fmt(RULES.VIRTUAL_TRY_MIN_RATING)} et au-dessus de la défense adverse des ${lineOfSlot(p.slot) === 'AV' ? 'avants' : 'trois-quarts'} (${fmt(def)}).`,
        });
      }
      if (p.played && (!motm || p.points > motm.points || (p.points === motm.points && (p.rating ?? 0) > (motm.rating ?? 0)))) {
        motm = { side, slot: p.slot, playerId: p.playerId, name: p.name, points: p.points, rating: p.rating };
      }
    }

    // Effet de la carte bonus
    let text = '';
    const card = team.cardPlayed;
    if (team.cardCancelled) text = 'Même carte des deux côtés : annulées et rendues.';
    else if (card === 'chistera') {
      const extra = team.players.filter((p) => p.doubled).reduce((s, p) => s + p.points / 2, 0);
      text = extra > 0 ? `La charnière a rapporté ${extra} point${extra > 1 ? 's' : ''} de plus (points doublés).` : 'La charnière n’a rien marqué : rien à doubler.';
    } else if (card === 'bus') {
      // Essais virtuels adverses empêchés : notes qui battaient la défense sans le bus.
      const blocked = opp.players.filter((p) => {
        if (!p.played || p.rating === null || p.realTries > 0 || p.virtualTry) return false;
        const def = team.defenseAverage[lineOfSlot(p.slot)];
        return p.rating >= RULES.VIRTUAL_TRY_MIN_RATING && p.rating > def - RULES.BUS_BONUS;
      }).length;
      text = blocked > 0 ? `Le bus a bloqué ${blocked} essai${blocked > 1 ? 's' : ''} virtuel${blocked > 1 ? 's' : ''} adverse${blocked > 1 ? 's' : ''}.` : `+${fmt(RULES.BUS_BONUS)} en défense, mais aucun essai virtuel à bloquer.`;
    } else if (card === 'carton_orange') {
      const target = opp.players.find((p) => p.cartonOrange);
      if (target && target.baseRating !== null && target.rating !== null) {
        const def = team.defenseAverage[lineOfSlot(target.slot)];
        const cost = target.realTries === 0 && !target.virtualTry && target.baseRating >= RULES.VIRTUAL_TRY_MIN_RATING && target.baseRating > def;
        text = `${target.name} passe de ${fmt(target.baseRating)} à ${fmt(target.rating)}${cost ? ' : essai virtuel envolé !' : '.'}`;
      } else text = 'Aucun joueur adverse noté : carton sans effet.';
    } else if (card === 'coaching_50') {
      const extra = substitutions.filter((s) => s.side === side && s.reason === 'note' && s.outRating !== null && s.outRating >= RULES.SUB_THRESHOLD).length;
      text = extra > 0 ? `${extra} remplacement${extra > 1 ? 's' : ''} déclenché${extra > 1 ? 's' : ''} grâce au seuil relevé à ${fmt(RULES.SUB_THRESHOLD_COACHING)}.` : 'Aucun remplacement de plus grâce au seuil relevé.';
    } else if (card === 'troisieme_mi_temps') {
      text = result.bonuses[side].includes('Troisième Mi-Temps') ? 'Victoire : +1 point au classement, la tournée est pour toi !' : 'Pas de victoire, pas de point bonus.';
    }
    if (card || team.cardCancelled) cards.push({ side, card, cancelled: team.cardCancelled, text: card ? `${CARD_INFO[card].name} — ${text}` : text });
  }
  return { motm, substitutions, virtualTries, cards };
}

function reactionsOf(db: Db, fixtureId: number, memberId: number) {
  const rows = all<{ emoji: string; n: number }>(db, 'SELECT emoji, COUNT(*) AS n FROM fixture_reactions WHERE fixture_id = ? GROUP BY emoji', [fixtureId]);
  const counts = Object.fromEntries(REACTIONS.map((e) => [e, rows.find((r) => r.emoji === e)?.n ?? 0])) as Record<Reaction, number>;
  const mine = get<{ emoji: Reaction }>(db, 'SELECT emoji FROM fixture_reactions WHERE fixture_id = ? AND member_id = ?', [fixtureId, memberId])?.emoji ?? null;
  return { counts, mine };
}

export function fixtureExtras(db: Db, userId: number, leagueId: number, fixtureId: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const f = loadFixture(db, leagueId, fixtureId);
  // Point de vue : le mien si je joue ce match, sinon celui de l'équipe à domicile.
  const me = f.home_member_id === member.id || f.away_member_id === member.id ? member.id : f.home_member_id;
  const opp = me === f.home_member_id ? f.away_member_id : f.home_member_id;
  const result = f.status === 'played' && f.details ? (JSON.parse(f.details) as MatchResult) : null;
  return {
    lineupStatus: f.status === 'played' ? null : { home: lineupSaved(db, f.home_member_id, f.gameweek), away: lineupSaved(db, f.away_member_id, f.gameweek) },
    headToHead: me && opp ? headToHead(db, leagueId, me, opp, f.id) : null,
    story: result ? matchStory(db, f.gameweek, result) : null,
    reactions: f.status === 'played' ? reactionsOf(db, f.id, member.id) : null,
  };
}

export function reactToFixture(db: Db, userId: number, leagueId: number, fixtureId: number, emoji: Reaction | null) {
  const { member } = requireMembership(db, userId, leagueId);
  const f = loadFixture(db, leagueId, fixtureId);
  if (f.status !== 'played') throw badRequest('On réagit une fois le match terminé !');
  if (emoji === null) run(db, 'DELETE FROM fixture_reactions WHERE fixture_id = ? AND member_id = ?', [f.id, member.id]);
  else {
    run(
      db,
      `INSERT INTO fixture_reactions (fixture_id, member_id, emoji) VALUES (?, ?, ?)
       ON CONFLICT (fixture_id, member_id) DO UPDATE SET emoji = excluded.emoji, created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
      [f.id, member.id, emoji],
    );
  }
  return reactionsOf(db, f.id, member.id);
}
