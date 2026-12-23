// Fiches joueurs et statistiques de ligue (calculées à partir des feuilles de match enregistrées).
import { all, type Db, get } from '../db.ts';
import { notFound } from '../errors.ts';
import { type Position, RULES, SLOT_POSITIONS, STARTER_SLOTS } from '../rules/constants.ts';
import type { MatchResult } from '../rules/scoring.ts';
import { requireMembership, standings } from './leagues.ts';
import { photoMap } from './photos.ts';

const realPoints = (s: { tries: number; conversions: number; penalties: number; drop_goals: number }) =>
  s.tries * RULES.TRY_POINTS + s.conversions * RULES.CONVERSION_POINTS + s.penalties * RULES.PENALTY_POINTS + s.drop_goals * RULES.DROP_POINTS;

/** Fiche d'un joueur du Top 14, indépendante des ligues : identité, prochain match, forme, historique. */
export function playerSheet(db: Db, playerId: number) {
  const player = get<{ id: number; first_name: string; last_name: string; club: string; position: string; price: number; active: number; unavailable: number; photo: string | null; photo_credit: string | null; photo_source: string | null; birth_date: string | null; nation: string | null; caps: number | null }>(
    db,
    `SELECT id, first_name, last_name, club, position, price, active, unavailable, photo_credit, photo_source, birth_date, nation, caps, photo_path(photo_file, photo_source) AS photo
       FROM real_players WHERE id = ?`,
    [playerId],
  );
  if (!player) throw notFound('Joueur introuvable');
  const history = all<{
    gameweek: number; label: string; minutes: number; rating: number; tries: number; conversions: number; penalties: number; drop_goals: number; source: string | null;
    home: string | null; away: string | null; home_score: number | null; away_score: number | null;
  }>(
    db,
    `SELECT s.gameweek, g.label, s.minutes, s.rating, s.tries, s.conversions, s.penalties, s.drop_goals, s.source, r.home, r.away, r.home_score, r.away_score
       FROM real_match_stats s JOIN gameweeks g ON g.number = s.gameweek
       LEFT JOIN real_matches r ON r.gameweek = s.gameweek AND (r.home = ? OR r.away = ?)
      WHERE s.player_id = ? ORDER BY s.gameweek DESC`,
    [player.club, player.club, playerId],
  ).map(({ source, home, away, home_score, away_score, ...h }) => {
    const atHome = home === player.club;
    return {
      ...h,
      points: realPoints(h),
      estimated: source === 'moteur',
      match: home && away ? { opponent: atHome ? away : home, home: atHome, score: home_score !== null && away_score !== null ? (atHome ? [home_score, away_score] : [away_score, home_score]) : null } : null,
    };
  });
  const played = history.filter((h) => h.minutes > 0);
  const avg = played.length ? played.reduce((a, h) => a + h.rating, 0) / played.length : null;
  const last3 = played.slice(0, 3);
  const next = get<{ id: number; gameweek: number; home: string; away: string; kickoff: string | null }>(
    db,
    "SELECT id, gameweek, home, away, kickoff FROM real_matches WHERE (home = ? OR away = ?) AND status IN ('scheduled','live') ORDER BY gameweek LIMIT 1",
    [player.club, player.club],
  );
  return {
    player,
    next: next ? { matchId: next.id, gameweek: next.gameweek, kickoff: next.kickoff, opponent: next.home === player.club ? next.away : next.home, home: next.home === player.club } : null,
    summary: {
      matches: played.length,
      averageRating: avg === null ? null : Math.round(avg * 100) / 100,
      form: last3.length ? Math.round((last3.reduce((a, h) => a + h.rating, 0) / last3.length) * 100) / 100 : null,
      tries: played.reduce((a, h) => a + h.tries, 0),
      points: played.reduce((a, h) => a + h.points, 0),
      minutes: played.reduce((a, h) => a + h.minutes, 0),
    },
    history,
    estimated: history.some((h) => h.estimated),
  };
}

const ownerIn = (db: Db, leagueId: number, playerId: number) =>
  get<{ member_id: number; team_name: string; paid: number }>(
    db,
    `SELECT m.id AS member_id, m.team_name, r.price AS paid FROM league_rosters r JOIN league_members m ON m.id = r.member_id
      WHERE r.league_id = ? AND r.player_id = ?`,
    [leagueId, playerId],
  );

/** Fiche vue depuis une ligue : le propriétaire et mon enchère en plus. */
export function playerDetail(db: Db, userId: number, leagueId: number, playerId: number) {
  const { league, member } = requireMembership(db, userId, leagueId);
  const sheet = playerSheet(db, playerId);
  const owner = ownerIn(db, leagueId, playerId);
  const myBid = get<{ id: number; amount: number }>(
    db,
    "SELECT id, amount FROM mercato_bids WHERE member_id = ? AND player_id = ? AND round = ? AND status = 'pending'",
    [member.id, playerId, league.mercato_round],
  );
  return { ...sheet, owner: owner ? { ...owner, mine: owner.member_id === member.id } : null, myBid: myBid ?? null };
}

/** Fiche vue depuis le Top 14 : la situation du joueur dans chacune de mes ligues en plus. */
export function playerEverywhere(db: Db, userId: number, playerId: number) {
  const sheet = playerSheet(db, playerId);
  const leagues = all<{ id: number; name: string; status: string; member_id: number }>(
    db,
    "SELECT l.id, l.name, l.status, m.id AS member_id FROM leagues l JOIN league_members m ON m.league_id = l.id WHERE m.user_id = ? AND l.status <> 'finished' ORDER BY l.name",
    [userId],
  ).map((l) => {
    const owner = ownerIn(db, l.id, playerId);
    return { id: l.id, name: l.name, status: l.status, owner: owner ? { team: owner.team_name, paid: owner.paid, mine: owner.member_id === l.member_id } : null };
  });
  return { ...sheet, leagues };
}

interface Agg {
  playerId: number;
  name: string;
  position: string | null;
  team: string;
  points: number;
  appearances: number;
  ratingSum: number;
  realTries: number;
  virtualTries: number;
  mvps: number;
}

/** Statistiques de la ligue : meilleurs joueurs alignés, hommes de la journée, records. */
export function leagueStats(db: Db, userId: number, leagueId: number) {
  requireMembership(db, userId, leagueId);
  const fixtures = all<{ id: number; gameweek: number; round: number; details: string; home_team: string; away_team: string; home_score: number; away_score: number }>(
    db,
    `SELECT f.id, f.gameweek, f.round, f.details, f.home_score, f.away_score,
            COALESCE(h.team_name,'Équipe supprimée') AS home_team, COALESCE(a.team_name,'Équipe supprimée') AS away_team
       FROM league_fixtures f
       LEFT JOIN league_members h ON h.id = f.home_member_id LEFT JOIN league_members a ON a.id = f.away_member_id
      WHERE f.league_id = ? AND f.status = 'played' AND f.details IS NOT NULL ORDER BY f.gameweek, f.id`,
    [leagueId],
  );

  const players = new Map<string, Agg>();
  const mvps = new Map<number, { gameweek: number; name: string; team: string; points: number; rating: number; playerId: number }>();
  let bestScore: { team: string; score: number; gameweek: number; fixtureId: number } | null = null;
  let biggestWin: { winner: string; loser: string; score: string; margin: number; gameweek: number; fixtureId: number } | null = null;
  let mostTries: { team: string; tries: number; gameweek: number; fixtureId: number } | null = null;

  for (const f of fixtures) {
    const result = JSON.parse(f.details) as MatchResult;
    for (const [side, team] of [[result.home, f.home_team], [result.away, f.away_team]] as const) {
      if (!bestScore || side.score > bestScore.score) bestScore = { team, score: side.score, gameweek: f.gameweek, fixtureId: f.id };
      if (!mostTries || side.tries > mostTries.tries) mostTries = { team, tries: side.tries, gameweek: f.gameweek, fixtureId: f.id };
      for (const p of side.players) {
        if (!p.playerId || !p.played) continue;
        const key = `${team}:${p.playerId}`;
        const a = players.get(key) ?? {
          playerId: p.playerId, name: p.name, position: p.position, team, points: 0, appearances: 0, ratingSum: 0, realTries: 0, virtualTries: 0, mvps: 0,
        };
        a.points += p.points;
        a.appearances++;
        a.ratingSum += p.rating ?? 0;
        a.realTries += p.realTries;
        a.virtualTries += p.virtualTry ? 1 : 0;
        players.set(key, a);
        const cur = mvps.get(f.gameweek);
        const r = p.rating ?? 0;
        if (!cur || p.points > cur.points || (p.points === cur.points && r > cur.rating)) {
          mvps.set(f.gameweek, { gameweek: f.gameweek, name: p.name, team, points: p.points, rating: r, playerId: p.playerId });
        }
      }
    }
    const margin = Math.abs(f.home_score - f.away_score);
    if (margin > 0 && (!biggestWin || margin > biggestWin.margin)) {
      const homeWon = f.home_score > f.away_score;
      biggestWin = {
        winner: homeWon ? f.home_team : f.away_team,
        loser: homeWon ? f.away_team : f.home_team,
        score: homeWon ? `${f.home_score}–${f.away_score}` : `${f.away_score}–${f.home_score}`,
        margin, gameweek: f.gameweek, fixtureId: f.id,
      };
    }
  }
  for (const m of mvps.values()) {
    const a = players.get(`${m.team}:${m.playerId}`);
    if (a) a.mvps++;
  }
  const list = [...players.values()].map((a) => ({
    playerId: a.playerId, name: a.name, position: a.position, team: a.team, points: a.points, appearances: a.appearances,
    averageRating: Math.round((a.ratingSum / a.appearances) * 100) / 100, realTries: a.realTries, virtualTries: a.virtualTries, mvps: a.mvps,
  }));
  return {
    gameweeksPlayed: new Set(fixtures.map((f) => f.gameweek)).size,
    topScorers: [...list].sort((a, b) => b.points - a.points || b.averageRating - a.averageRating).slice(0, 10),
    topRated: [...list].filter((p) => p.appearances >= Math.min(2, mvps.size)).sort((a, b) => b.averageRating - a.averageRating).slice(0, 5),
    virtualKings: [...list].filter((p) => p.virtualTries > 0).sort((a, b) => b.virtualTries - a.virtualTries || b.points - a.points).slice(0, 5),
    mvps: [...mvps.values()].sort((a, b) => b.gameweek - a.gameweek),
    records: { bestScore, biggestWin, mostTries },
  };
}

// ---------------------------------------------------------------------------------------------
// v0.4 : équipe type, évolution du classement, records, classements individuels, managers, partage.
// Tout est recalculé à partir des matchs joués (league_fixtures.details = MatchResult en JSON).
// ---------------------------------------------------------------------------------------------

export interface PlayedFixture {
  id: number;
  gameweek: number;
  round: number;
  home_member_id: number | null;
  away_member_id: number | null;
  home_team: string;
  away_team: string;
  home_score: number;
  away_score: number;
  home_points: number;
  away_points: number;
  home_tries: number;
  away_tries: number;
  result: MatchResult | null;
}

/** Matchs joués d'une ligue, dans l'ordre chronologique. */
export function playedFixtures(db: Db, leagueId: number): PlayedFixture[] {
  return all<Omit<PlayedFixture, 'result'> & { details: string | null }>(
    db,
    `SELECT f.id, f.gameweek, f.round, f.home_member_id, f.away_member_id, f.details,
            f.home_score, f.away_score, f.home_points, f.away_points, f.home_tries, f.away_tries,
            COALESCE(h.team_name,'Équipe supprimée') AS home_team, COALESCE(a.team_name,'Équipe supprimée') AS away_team
       FROM league_fixtures f
       LEFT JOIN league_members h ON h.id = f.home_member_id LEFT JOIN league_members a ON a.id = f.away_member_id
      WHERE f.league_id = ? AND f.status = 'played' ORDER BY f.gameweek, f.id`,
    [leagueId],
  ).map(({ details, ...f }) => ({ ...f, result: details ? (JSON.parse(details) as MatchResult) : null }));
}

const r2 = (n: number) => Math.round(n * 100) / 100;

// --- 39. Équipe type de la journée -------------------------------------------------------------

export interface TeamOfWeekPlayer {
  slot: number;
  playerId: number;
  name: string;
  position: Position;
  club: string | null;
  /** Chemin de la photo (/photos/...) ou null. */
  photo?: string | null;
  team: string;
  memberId: number | null;
  points: number;
  rating: number | null;
  realTries: number;
  virtualTry: boolean;
}

/**
 * Meilleur XV d'une journée parmi tous les joueurs alignés (ayant joué) de la ligue.
 * Attribution gloutonne par points (puis note) : d'abord au poste principal de chaque numéro,
 * puis aux postes secondaires acceptés (SLOT_POSITIONS) pour les numéros restés libres.
 */
export function bestXV(
  candidates: Omit<TeamOfWeekPlayer, 'slot'>[],
): TeamOfWeekPlayer[] {
  const seen = new Set<number>();
  const pool = [...candidates]
    .sort((a, b) => b.points - a.points || (b.rating ?? 0) - (a.rating ?? 0) || a.playerId - b.playerId)
    .filter((c) => (seen.has(c.playerId) ? false : (seen.add(c.playerId), true)));
  const taken = new Set<number>();
  const out = new Map<number, TeamOfWeekPlayer>();
  for (const pass of [0, 1]) {
    for (const c of pool) {
      if (taken.has(c.playerId)) continue;
      const slot = STARTER_SLOTS.find((s) =>
        !out.has(s) && (pass === 0 ? SLOT_POSITIONS[s][0] === c.position : SLOT_POSITIONS[s].includes(c.position)),
      );
      if (slot === undefined) continue;
      out.set(slot, { ...c, slot });
      taken.add(c.playerId);
    }
  }
  return [...out.values()].sort((a, b) => a.slot - b.slot);
}

export function teamOfTheWeek(db: Db, userId: number, leagueId: number, gameweek?: number) {
  requireMembership(db, userId, leagueId);
  const fixtures = playedFixtures(db, leagueId).filter((f) => f.result);
  const gameweeks = [...new Set(fixtures.map((f) => f.gameweek))];
  const gw = gameweek ?? gameweeks.at(-1) ?? null;
  if (gw === null || !gameweeks.includes(gw)) return { gameweeks, gameweek: gw, players: [] as TeamOfWeekPlayer[], total: 0 };
  const clubs = new Map(all<{ id: number; club: string }>(db, 'SELECT id, club FROM real_players').map((p) => [p.id, p.club]));
  const photos = photoMap(db);
  const candidates: Omit<TeamOfWeekPlayer, 'slot'>[] = [];
  for (const f of fixtures.filter((x) => x.gameweek === gw)) {
    for (const [side, team, memberId] of [
      [f.result!.home, f.home_team, f.home_member_id],
      [f.result!.away, f.away_team, f.away_member_id],
    ] as const) {
      for (const p of side.players) {
        if (!p.playerId || !p.played || !p.position || p.slot > 15) continue;
        candidates.push({
          playerId: p.playerId, name: p.name, position: p.position, club: clubs.get(p.playerId) ?? null, photo: photos.get(p.playerId) ?? null, team, memberId,
          points: p.points, rating: p.rating, realTries: p.realTries, virtualTry: p.virtualTry,
        });
      }
    }
  }
  const players = bestXV(candidates);
  return { gameweeks, gameweek: gw, players, total: players.reduce((a, p) => a + p.points, 0) };
}

// --- 40. Évolution du classement journée par journée --------------------------------------------

interface TableRow {
  member_id: number;
  team_name: string;
  table_points: number;
  points_for: number;
  points_against: number;
}

function sortTable(rows: TableRow[]) {
  return [...rows].sort(
    (a, b) =>
      b.table_points - a.table_points ||
      b.points_for - b.points_against - (a.points_for - a.points_against) ||
      b.points_for - a.points_for ||
      a.team_name.localeCompare(b.team_name),
  );
}

export function rankingHistory(db: Db, userId: number, leagueId: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const members = all<{ id: number; team_name: string }>(db, 'SELECT id, team_name FROM league_members WHERE league_id = ? ORDER BY joined_at, id', [leagueId]);
  const table = new Map<number, TableRow>(members.map((m) => [m.id, { member_id: m.id, team_name: m.team_name, table_points: 0, points_for: 0, points_against: 0 }]));
  const series = new Map<number, { ranks: number[]; points: number[] }>(members.map((m) => [m.id, { ranks: [], points: [] }]));
  const fixtures = playedFixtures(db, leagueId);
  const gameweeks = [...new Set(fixtures.map((f) => f.gameweek))];
  for (const gw of gameweeks) {
    for (const f of fixtures.filter((x) => x.gameweek === gw)) {
      for (const [id, pf, pa, pts] of [
        [f.home_member_id, f.home_score, f.away_score, f.home_points],
        [f.away_member_id, f.away_score, f.home_score, f.away_points],
      ] as const) {
        const row = id ? table.get(id) : undefined;
        if (!row) continue;
        row.points_for += pf;
        row.points_against += pa;
        row.table_points += pts;
      }
    }
    sortTable([...table.values()]).forEach((row, i) => {
      const s = series.get(row.member_id)!;
      s.ranks.push(i + 1);
      s.points.push(row.table_points);
    });
  }
  return {
    gameweeks,
    teamCount: members.length,
    myMemberId: member.id,
    teams: members.map((m) => ({ member_id: m.id, team_name: m.team_name, ...series.get(m.id)! })),
  };
}

// --- 41. Records de la ligue ---------------------------------------------------------------------

export interface LeagueRecords {
  bestScore: { team: string; score: number; gameweek: number; fixtureId: number } | null;
  biggestWin: { winner: string; loser: string; score: string; margin: number; gameweek: number; fixtureId: number } | null;
  bestPlayerMatch: { name: string; playerId: number; team: string; points: number; rating: number | null; gameweek: number; fixtureId: number } | null;
  longestWinStreak: { team: string; memberId: number; count: number; fromGameweek: number; toGameweek: number } | null;
  mostTries: { team: string; tries: number; realTries: number; virtualTries: number; gameweek: number; fixtureId: number } | null;
}

/** Calcul pur des records à partir des matchs joués (réutilisé par l'archive de saison). */
export function computeRecords(fixtures: PlayedFixture[]): LeagueRecords {
  const rec: LeagueRecords = { bestScore: null, biggestWin: null, bestPlayerMatch: null, longestWinStreak: null, mostTries: null };
  const streaks = new Map<number, { team: string; count: number; from: number }>();
  for (const f of fixtures) {
    const sides = [
      { team: f.home_team, memberId: f.home_member_id, score: f.home_score, opp: f.away_score, res: f.result?.home },
      { team: f.away_team, memberId: f.away_member_id, score: f.away_score, opp: f.home_score, res: f.result?.away },
    ];
    for (const s of sides) {
      if (!rec.bestScore || s.score > rec.bestScore.score) rec.bestScore = { team: s.team, score: s.score, gameweek: f.gameweek, fixtureId: f.id };
      if (s.res) {
        const tries = s.res.realTries + s.res.virtualTries;
        if (!rec.mostTries || tries > rec.mostTries.tries) {
          rec.mostTries = { team: s.team, tries, realTries: s.res.realTries, virtualTries: s.res.virtualTries, gameweek: f.gameweek, fixtureId: f.id };
        }
        for (const p of s.res.players) {
          if (!p.playerId || !p.played) continue;
          if (!rec.bestPlayerMatch || p.points > rec.bestPlayerMatch.points || (p.points === rec.bestPlayerMatch.points && (p.rating ?? 0) > (rec.bestPlayerMatch.rating ?? 0))) {
            rec.bestPlayerMatch = { name: p.name, playerId: p.playerId, team: s.team, points: p.points, rating: p.rating, gameweek: f.gameweek, fixtureId: f.id };
          }
        }
      }
      if (s.memberId) {
        const cur = streaks.get(s.memberId);
        if (s.score > s.opp) {
          const next = cur && cur.count > 0 ? { ...cur, count: cur.count + 1 } : { team: s.team, count: 1, from: f.gameweek };
          streaks.set(s.memberId, next);
          if (!rec.longestWinStreak || next.count > rec.longestWinStreak.count) {
            rec.longestWinStreak = { team: s.team, memberId: s.memberId, count: next.count, fromGameweek: next.from, toGameweek: f.gameweek };
          }
        } else {
          streaks.set(s.memberId, { team: s.team, count: 0, from: f.gameweek });
        }
      }
    }
    const margin = Math.abs(f.home_score - f.away_score);
    if (margin > 0 && (!rec.biggestWin || margin > rec.biggestWin.margin)) {
      const homeWon = f.home_score > f.away_score;
      rec.biggestWin = {
        winner: homeWon ? f.home_team : f.away_team,
        loser: homeWon ? f.away_team : f.home_team,
        score: homeWon ? `${f.home_score}–${f.away_score}` : `${f.away_score}–${f.home_score}`,
        margin, gameweek: f.gameweek, fixtureId: f.id,
      };
    }
  }
  return rec;
}

export function leagueRecords(db: Db, userId: number, leagueId: number) {
  requireMembership(db, userId, leagueId);
  return computeRecords(playedFixtures(db, leagueId));
}

// --- 42. Classements individuels ------------------------------------------------------------------

export interface LeaderRow {
  playerId: number;
  name: string;
  position: Position | null;
  team: string;
  points: number;
  appearances: number;
  averageRating: number;
  realTries: number;
  virtualTries: number;
  mvps: number;
}

/** Nombre de matchs minimum pour figurer au classement des notes. */
export const MIN_MATCHES_FOR_RATING = 3;

export function computeLeaders(fixtures: PlayedFixture[], limit = 10) {
  const agg = new Map<string, LeaderRow & { ratingSum: number }>();
  for (const f of fixtures) {
    if (!f.result) continue;
    let mvp: { key: string; points: number; rating: number } | null = null;
    for (const [side, team] of [[f.result.home, f.home_team], [f.result.away, f.away_team]] as const) {
      for (const p of side.players) {
        if (!p.playerId || !p.played) continue;
        const key = `${team}:${p.playerId}`;
        const a = agg.get(key) ?? {
          playerId: p.playerId, name: p.name, position: p.position, team, points: 0, appearances: 0, averageRating: 0,
          ratingSum: 0, realTries: 0, virtualTries: 0, mvps: 0,
        };
        a.points += p.points;
        a.appearances++;
        a.ratingSum += p.rating ?? 0;
        a.realTries += p.realTries;
        a.virtualTries += p.virtualTry ? 1 : 0;
        agg.set(key, a);
        const r = p.rating ?? 0;
        if (!mvp || p.points > mvp.points || (p.points === mvp.points && r > mvp.rating)) mvp = { key, points: p.points, rating: r };
      }
    }
    // Homme du match : le plus de points (puis la meilleure note) des deux équipes.
    if (mvp) agg.get(mvp.key)!.mvps++;
  }
  const list: LeaderRow[] = [...agg.values()].map(({ ratingSum, ...a }) => ({ ...a, averageRating: r2(ratingSum / a.appearances) }));
  const top = (filter: (p: LeaderRow) => boolean, cmp: (a: LeaderRow, b: LeaderRow) => number) =>
    list.filter(filter).sort((a, b) => cmp(a, b) || b.points - a.points || a.name.localeCompare(b.name)).slice(0, limit);
  return {
    minMatchesForRating: MIN_MATCHES_FOR_RATING,
    scorers: top((p) => p.points > 0, (a, b) => b.points - a.points),
    realTries: top((p) => p.realTries > 0, (a, b) => b.realTries - a.realTries),
    virtualTries: top((p) => p.virtualTries > 0, (a, b) => b.virtualTries - a.virtualTries),
    ratings: top((p) => p.appearances >= MIN_MATCHES_FOR_RATING, (a, b) => b.averageRating - a.averageRating),
    mvps: top((p) => p.mvps > 0, (a, b) => b.mvps - a.mvps),
  };
}

export function leagueLeaders(db: Db, userId: number, leagueId: number) {
  requireMembership(db, userId, leagueId);
  return computeLeaders(playedFixtures(db, leagueId));
}

// --- 44. Statistiques par manager -----------------------------------------------------------------

type Outcome = 'V' | 'N' | 'D';
interface MatchLine { fixtureId: number; gameweek: number; opponent: string; scored: number; conceded: number; outcome: Outcome }

export function managerStats(db: Db, userId: number, leagueId: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const members = all<{ id: number; team_name: string; username: string | null }>(
    db,
    'SELECT m.id, m.team_name, u.username FROM league_members m LEFT JOIN users u ON u.id = m.user_id WHERE m.league_id = ? ORDER BY m.joined_at, m.id',
    [leagueId],
  );
  const fixtures = playedFixtures(db, leagueId);
  const managers = members.map((m) => {
    const matches: MatchLine[] = [];
    for (const f of fixtures) {
      const home = f.home_member_id === m.id;
      if (!home && f.away_member_id !== m.id) continue;
      const scored = home ? f.home_score : f.away_score;
      const conceded = home ? f.away_score : f.home_score;
      matches.push({
        fixtureId: f.id, gameweek: f.gameweek, opponent: home ? f.away_team : f.home_team, scored, conceded,
        outcome: scored > conceded ? 'V' : scored === conceded ? 'N' : 'D',
      });
    }
    const last = matches.at(-1);
    let streak: { outcome: Outcome; count: number } | null = null;
    if (last) {
      let count = 0;
      for (let i = matches.length - 1; i >= 0 && matches[i].outcome === last.outcome; i--) count++;
      streak = { outcome: last.outcome, count };
    }
    const byMargin = [...matches].sort((a, b) => b.scored - b.conceded - (a.scored - a.conceded) || b.scored - a.scored || a.gameweek - b.gameweek);
    const n = matches.length;
    return {
      member_id: m.id,
      team_name: m.team_name,
      username: m.username,
      played: n,
      won: matches.filter((x) => x.outcome === 'V').length,
      drawn: matches.filter((x) => x.outcome === 'N').length,
      lost: matches.filter((x) => x.outcome === 'D').length,
      /** 5 derniers résultats, du plus ancien au plus récent. */
      form: matches.slice(-5).map((x) => x.outcome),
      streak,
      averageFor: n ? r2(matches.reduce((a, x) => a + x.scored, 0) / n) : 0,
      averageAgainst: n ? r2(matches.reduce((a, x) => a + x.conceded, 0) / n) : 0,
      best: byMargin[0] ?? null,
      worst: n ? byMargin[n - 1] : null,
    };
  });
  return { myMemberId: member.id, managers };
}

// --- 45. Partage du classement ----------------------------------------------------------------------

export function standingsShareText(db: Db, userId: number, leagueId: number) {
  const { league } = requireMembership(db, userId, leagueId);
  const table = standings(db, leagueId);
  const lastGw = get<{ gw: number | null }>(db, "SELECT MAX(gameweek) AS gw FROM league_fixtures WHERE league_id = ? AND status = 'played'", [leagueId])!.gw;
  const medals = ['🥇', '🥈', '🥉'];
  const head =
    league.status === 'finished'
      ? `🏆 ${league.name} — classement final`
      : lastGw
        ? `🏉 ${league.name} — classement après la J${lastGw}`
        : `🏉 ${league.name} — classement`;
  const lines = table.map((s, i) => {
    const diff = s.points_for - s.points_against;
    const rank = medals[i] ?? `${i + 1}.`;
    return `${rank} ${s.team_name} — ${s.table_points} pts (${s.won}V ${s.drawn}N ${s.lost}D, ${diff > 0 ? '+' : ''}${diff})`;
  });
  const tail = league.status === 'finished' && table[0] ? `\n\n🍾 ${table[0].team_name} soulève le Brémus !` : '';
  return { text: `${head}\n\n${lines.join('\n')}${tail}\n\nEnvoyé depuis Mon Brémus 🍺` };
}
