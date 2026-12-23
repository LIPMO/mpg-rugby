// Le direct du week-end : score provisoire d'un duel tant que la journée n'est pas calculée.
import { all, type Db } from '../db.ts';
import type { Position } from '../rules/constants.ts';
import { computeMatch, type PlayerInfo, type PlayerLine, type PlayerStats, type TeamResult } from '../rules/scoring.ts';
import { nowIso } from './leagues.ts';
import { effectiveLineup, ensureLineups } from './lineups.ts';
import { photoMap } from './photos.ts';

export function loadPlayers(db: Db): Map<number, PlayerInfo> {
  const rows = all<{ id: number; first_name: string; last_name: string; position: Position }>(db, 'SELECT id, first_name, last_name, position FROM real_players');
  return new Map(rows.map((r) => [r.id, { id: r.id, name: `${r.first_name} ${r.last_name}`, position: r.position }]));
}

export function loadStats(db: Db, gameweek: number): Map<number, PlayerStats> {
  const rows = all<{ player_id: number; minutes: number; rating: number; tries: number; conversions: number; penalties: number; drop_goals: number }>(
    db,
    'SELECT * FROM real_match_stats WHERE gameweek = ?',
    [gameweek],
  );
  return new Map(
    rows.map((r) => [r.player_id, { minutes: r.minutes, rating: r.rating, tries: r.tries, conversions: r.conversions, penalties: r.penalties, dropGoals: r.drop_goals }]),
  );
}

/** Joueur dont le match n'est pas fini : ni absent, ni noté, il attend. */
const WAITING: PlayerStats = { minutes: 80, rating: 6, tries: 0, conversions: 0, penalties: 0, dropGoals: 0 };

export type LiveLine = PlayerLine & { waiting?: boolean; photo?: string | null };
export type LiveTeam = Omit<TeamResult, 'players'> & { players: LiveLine[] };

export interface LiveDuel {
  home: LiveTeam;
  away: LiveTeam;
  /** Titulaires dont le match reste à finir. */
  waiting: { home: number; away: number };
  finished: number;
  total: number;
}

export function liveDuel(db: Db, leagueId: number, gameweek: number, homeId: number | null, awayId: number | null): LiveDuel | null {
  const matches = all<{ home: string; away: string; status: string; stats_source: string | null }>(db, 'SELECT home, away, status, stats_source FROM real_matches WHERE gameweek = ?', [gameweek]);
  if (!matches.length) return null;
  ensureLineups(db, leagueId, gameweek);
  const open = new Set(matches.filter((m) => !(m.status === 'finished' && m.stats_source) && m.status !== 'postponed').flatMap((m) => [m.home, m.away]));
  const players = loadPlayers(db);
  const stats = loadStats(db, gameweek);
  const empty = { slots: {}, card: null };
  const home = homeId ? effectiveLineup(db, homeId, gameweek) : empty;
  const away = awayId ? effectiveLineup(db, awayId, gameweek) : empty;
  const ids = [...Object.values(home.slots), ...Object.values(away.slots)].filter((x): x is number => !!x);
  const waiting = new Set<number>();
  if (open.size && ids.length) {
    for (const p of all<{ id: number; club: string }>(db, `SELECT id, club FROM real_players WHERE id IN (${ids.map(() => '?').join(',')})`, ids)) {
      if (open.has(p.club) && !stats.has(p.id)) {
        waiting.add(p.id);
        stats.set(p.id, WAITING);
      }
    }
  }
  const r = computeMatch(home, away, players, stats);
  const photos = photoMap(db);
  const view = (t: TeamResult): LiveTeam => ({
    ...t,
    players: t.players.map((p) => ({
      ...p,
      photo: p.playerId ? (photos.get(p.playerId) ?? null) : null,
      ...(p.playerId && waiting.has(p.playerId) ? { waiting: true, rating: null, baseRating: null, played: false, cartonOrange: false } : {}),
    })),
  });
  const left = (t: TeamResult) => t.players.filter((p) => p.slot <= 15 && p.playerId && waiting.has(p.playerId)).length;
  return { home: view(r.home), away: view(r.away), waiting: { home: left(r.home), away: left(r.away) }, finished: matches.length - open.size / 2, total: matches.length };
}

/** Mes duels en cours, toutes ligues confondues. */
export function myLive(db: Db, userId: number) {
  return all<{ id: number; league_id: number; league: string; gameweek: number; home_member_id: number | null; away_member_id: number | null; home: string; away: string; me: number }>(
    db,
    `SELECT f.id, f.league_id, l.name AS league, f.gameweek, f.home_member_id, f.away_member_id,
            COALESCE(h.team_name, 'Équipe supprimée') AS home, COALESCE(a.team_name, 'Équipe supprimée') AS away, me.id AS me
       FROM league_fixtures f JOIN leagues l ON l.id = f.league_id JOIN gameweeks g ON g.number = f.gameweek
       JOIN league_members me ON me.league_id = f.league_id AND me.user_id = ? AND me.id IN (f.home_member_id, f.away_member_id)
       LEFT JOIN league_members h ON h.id = f.home_member_id LEFT JOIN league_members a ON a.id = f.away_member_id
      WHERE f.status = 'scheduled' AND g.first_kickoff <= ? ORDER BY f.gameweek, l.name`,
    [userId, nowIso()],
  ).map((f) => {
    const d = liveDuel(db, f.league_id, f.gameweek, f.home_member_id, f.away_member_id);
    return {
      fixtureId: f.id, leagueId: f.league_id, league: f.league, gameweek: f.gameweek, mine: f.me === f.home_member_id ? ('home' as const) : ('away' as const),
      home: { team: f.home, score: d?.home.score ?? null, waiting: d?.waiting.home ?? 0 },
      away: { team: f.away, score: d?.away.score ?? null, waiting: d?.waiting.away ?? 0 },
      finished: d?.finished ?? 0, total: d?.total ?? 0,
    };
  });
}
