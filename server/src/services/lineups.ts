// Compositions du XV + banc, et cartes bonus.
import { all, type Db, get, run } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { ALL_SLOTS, type Card, CARD_INFO, CARDS, type Position, SLOT_POSITIONS } from '../rules/constants.ts';
import { getGameweek, isLocked, type LeagueRow, type MemberRow, nextOpenGameweek, requireMembership } from './leagues.ts';

export type Slots = Record<string, number | null>;

export interface LineupRow {
  id: number;
  member_id: number;
  gameweek: number;
  slots: string;
  card: Card | null;
  card_status: 'played' | 'cancelled' | null;
}

export function parseSlots(json: string | null | undefined): Slots {
  try {
    return json ? (JSON.parse(json) as Slots) : {};
  } catch {
    return {};
  }
}

/** Compo d'une journée ; à défaut, la dernière compo précédente est reprise (sans la carte bonus). */
export function effectiveLineup(db: Db, memberId: number, gameweek: number): { slots: Slots; card: Card | null; inherited: boolean } {
  const own = get<LineupRow>(db, 'SELECT * FROM weekly_lineups WHERE member_id = ? AND gameweek = ?', [memberId, gameweek]);
  if (own) return { slots: onlyOwned(db, memberId, parseSlots(own.slots)), card: own.card, inherited: false };
  const prev = get<LineupRow>(db, 'SELECT * FROM weekly_lineups WHERE member_id = ? AND gameweek < ? ORDER BY gameweek DESC LIMIT 1', [memberId, gameweek]);
  return { slots: onlyOwned(db, memberId, parseSlots(prev?.slots)), card: null, inherited: !!prev };
}

/**
 * Un joueur libéré (ou parti chez un autre manager) depuis l'enregistrement de la compo laisse sa place vide :
 * il ne peut ni marquer pour son ancien manager, ni compter dans deux équipes la même journée.
 * (Les libérations sont bloquées entre le coup d'envoi et le calcul : l'effectif actuel est celui du match.)
 */
function onlyOwned(db: Db, memberId: number, slots: Slots): Slots {
  const owned = new Set(all<{ player_id: number }>(db, 'SELECT player_id FROM league_rosters WHERE member_id = ?', [memberId]).map((r) => r.player_id));
  return Object.fromEntries(Object.entries(slots).map(([slot, id]) => [slot, id !== null && owned.has(id) ? id : null]));
}

export function cardInventory(db: Db, league: LeagueRow, member: MemberRow, excludeGameweek?: number) {
  const used = all<{ card: Card; n: number }>(
    db,
    `SELECT card, COUNT(*) AS n FROM weekly_lineups
      WHERE member_id = ? AND card IS NOT NULL AND COALESCE(card_status, '') <> 'cancelled' AND gameweek <> ?
      GROUP BY card`,
    [member.id, excludeGameweek ?? -1],
  );
  const usedMap = new Map(used.map((u) => [u.card, u.n]));
  return CARDS.map((c) => ({
    id: c,
    ...CARD_INFO[c],
    remaining: Math.max(0, league.cards_per_season - (usedMap.get(c) ?? 0)),
    total: league.cards_per_season,
  }));
}

function leagueGameweeks(db: Db, leagueId: number): number[] {
  return all<{ gameweek: number }>(db, 'SELECT DISTINCT gameweek FROM league_fixtures WHERE league_id = ? ORDER BY gameweek', [leagueId]).map((r) => r.gameweek);
}

export function getLineup(db: Db, userId: number, leagueId: number, gameweekParam?: number) {
  const { league, member } = requireMembership(db, userId, leagueId);
  const gws = leagueGameweeks(db, leagueId);
  let gameweek = gameweekParam;
  if (!gameweek) {
    const next = nextOpenGameweek(db);
    gameweek = gws.find((g) => next && g >= next.number) ?? gws[gws.length - 1] ?? next?.number;
  }
  if (!gameweek) throw badRequest('Aucune journée programmée');
  const gw = getGameweek(db, gameweek);
  if (!gw) throw notFound('Journée introuvable');
  const lineup = effectiveLineup(db, member.id, gameweek);
  const roster = all<{ id: number; first_name: string; last_name: string; club: string; position: Position; photo: string | null }>(
    db,
    `SELECT p.id, p.first_name, p.last_name, p.club, p.position, ('/photos/' || p.photo_file) AS photo FROM league_rosters r JOIN real_players p ON p.id = r.player_id
      WHERE r.member_id = ? ORDER BY p.last_name`,
    [member.id],
  );
  const fixture = get<{ id: number; home_member_id: number; away_member_id: number; home_team: string; away_team: string }>(
    db,
    `SELECT f.id, f.home_member_id, f.away_member_id, COALESCE(h.team_name,'Équipe supprimée') AS home_team, COALESCE(a.team_name,'Équipe supprimée') AS away_team
       FROM league_fixtures f LEFT JOIN league_members h ON h.id = f.home_member_id LEFT JOIN league_members a ON a.id = f.away_member_id
      WHERE f.league_id = ? AND f.gameweek = ? AND (f.home_member_id = ? OR f.away_member_id = ?)`,
    [leagueId, gameweek, member.id, member.id],
  );
  return {
    gameweek: gw,
    locked: isLocked(gw),
    leagueGameweeks: gws,
    slots: lineup.slots,
    card: lineup.card,
    inherited: lineup.inherited,
    roster,
    cards: cardInventory(db, league, member, gameweek),
    fixture: fixture ?? null,
  };
}

export function saveLineup(db: Db, userId: number, leagueId: number, gameweek: number, slots: Slots, card: Card | null) {
  const { league, member } = requireMembership(db, userId, leagueId);
  if (league.status !== 'season') throw badRequest("La saison n'a pas commencé");
  const gw = getGameweek(db, gameweek);
  if (!gw) throw notFound('Journée introuvable');
  if (isLocked(gw)) throw badRequest('Trop tard : le coup d’envoi de la journée est passé');
  if (!leagueGameweeks(db, leagueId).includes(gameweek)) throw badRequest("Ta ligue ne joue pas cette journée");

  const owned = new Map(
    all<{ id: number; position: Position }>(
      db,
      'SELECT p.id, p.position FROM league_rosters r JOIN real_players p ON p.id = r.player_id WHERE r.member_id = ?',
      [member.id],
    ).map((p) => [p.id, p.position]),
  );
  const clean: Slots = {};
  const seen = new Set<number>();
  for (const [key, value] of Object.entries(slots)) {
    const slot = Number(key);
    if (!ALL_SLOTS.includes(slot)) throw badRequest(`Numéro invalide : ${key}`);
    if (value === null || value === undefined) continue;
    const position = owned.get(value);
    if (!position) throw badRequest("Un joueur sélectionné n'est pas dans ton effectif");
    if (seen.has(value)) throw badRequest('Un joueur ne peut occuper qu’un seul poste');
    seen.add(value);
    const allowed = SLOT_POSITIONS[slot];
    if (allowed && !allowed.includes(position)) throw badRequest(`Poste incompatible pour le n°${slot}`);
    clean[String(slot)] = value;
  }
  if (card) {
    const inv = cardInventory(db, league, member, gameweek).find((c) => c.id === card);
    if (!inv || inv.remaining <= 0) throw badRequest('Tu n’as plus cette carte bonus');
  }
  run(
    db,
    `INSERT INTO weekly_lineups (league_id, member_id, gameweek, slots, card) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (member_id, gameweek) DO UPDATE SET slots = excluded.slots, card = excluded.card,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
    [leagueId, member.id, gameweek, JSON.stringify(clean), card],
  );
  return getLineup(db, userId, leagueId, gameweek);
}
