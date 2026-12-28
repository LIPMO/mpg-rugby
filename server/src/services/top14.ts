// Le vrai Top 14 vu depuis le jeu : journées, résultats, classement, feuilles de match, clubs.
import { all, type Db, get } from '../db.ts';
import { notFound } from '../errors.ts';
import { type Position, POSITIONS } from '../rules/constants.ts';
import { findClub, SEASON, TOP14_CLUBS } from '../top14/clubs.ts';
import { realTable, ROUNDS } from '../top14/season.ts';
import { photoSql } from './photos.ts';
import { type RealMatchRow, roundState } from './realStats.ts';

export const CREDITS = 'Effectifs et résultats : Wikipédia (CC BY-SA 4.0). Horaires et scores : TheSportsDB. Notes individuelles estimées par le jeu.';

const colorsOf = (club: string) => findClub(club)?.colors ?? ['#6b4a2f', '#f5a524'];

function matchView(m: RealMatchRow) {
  return {
    id: m.id, gameweek: m.gameweek, kickoff: m.kickoff, status: m.status,
    home: { club: m.home, colors: colorsOf(m.home), score: m.home_score, tries: m.home_tries },
    away: { club: m.away, colors: colorsOf(m.away), score: m.away_score, tries: m.away_tries },
    provisional: m.status === 'scheduled' && !!m.provisional,
    ratings: m.stats_source === 'feuille' ? 'composition réelle' : m.stats_source ? 'estimées' : null,
  };
}

/** Journée à l'affiche : celle en cours, sinon la prochaine, sinon la dernière. */
export function currentRound(db: Db): number {
  const open = get<{ n: number | null }>(db, 'SELECT MIN(number) AS n FROM gameweeks WHERE closed_at IS NULL AND number IN (SELECT gameweek FROM real_matches)')?.n;
  return open ?? get<{ n: number | null }>(db, 'SELECT MAX(gameweek) AS n FROM real_matches')?.n ?? 1;
}

export function top14Overview(db: Db) {
  const rounds = all<{ number: number; label: string; first_kickoff: string; closed_at: string | null; total: number; finished: number }>(
    db,
    `SELECT g.number, g.label, g.first_kickoff, g.closed_at, COUNT(r.id) AS total, SUM(r.status = 'finished') AS finished
       FROM gameweeks g JOIN real_matches r ON r.gameweek = g.number GROUP BY g.number ORDER BY g.number`,
  );
  const player = `SELECT p.id, p.first_name, p.last_name, p.club, p.position, ${photoSql('p')}`;
  return {
    available: rounds.length > 0,
    season: SEASON,
    totalRounds: ROUNDS,
    current: currentRound(db),
    rounds: rounds.map((r) => ({
      number: r.number, label: r.label, kickoff: r.first_kickoff, total: r.total, finished: r.finished,
      state: r.finished === r.total ? 'played' : new Date(r.first_kickoff).getTime() <= Date.now() ? 'live' : 'upcoming',
    })),
    table: realTable(db).map((r, i) => ({ rank: i + 1, ...r, colors: colorsOf(r.club) })),
    leaders: {
      tries: all(db, `${player}, p.season_tries AS value FROM real_players p WHERE p.active = 1 AND p.season_tries > 0 ORDER BY p.season_tries DESC, p.skill DESC LIMIT 10`),
      points: all(db, `${player}, p.season_points AS value FROM real_players p WHERE p.active = 1 AND p.season_points > 0 ORDER BY p.season_points DESC, p.skill DESC LIMIT 10`),
      ratings: all(
        db,
        `${player}, ROUND(AVG(s.rating), 2) AS value, COUNT(*) AS matches FROM real_players p JOIN real_match_stats s ON s.player_id = p.id
          WHERE p.active = 1 AND s.minutes > 0 GROUP BY p.id HAVING COUNT(*) >= (SELECT COUNT(DISTINCT gameweek) FROM real_match_stats) / 2.0 ORDER BY AVG(s.rating) DESC LIMIT 10`,
      ),
    },
    credits: CREDITS,
  };
}

export function top14Round(db: Db, number: number) {
  const g = get<{ number: number; label: string; first_kickoff: string; closed_at: string | null }>(db, 'SELECT * FROM gameweeks WHERE number = ?', [number]);
  const rows = all<RealMatchRow>(db, 'SELECT * FROM real_matches WHERE gameweek = ? ORDER BY kickoff IS NULL, kickoff, id', [number]);
  if (!g || !rows.length) throw notFound('Journée introuvable');
  const s = roundState(db, number);
  return {
    number: g.number, label: g.label, kickoff: g.first_kickoff, closed: !!g.closed_at, finished: s.finished, total: s.total, duelsAt: s.expectedAt,
    matches: rows.map((m) => ({ ...matchView(m), edited: !!m.edited })),
  };
}

export interface RatedPlayer {
  id: number;
  first_name: string;
  last_name: string;
  position: Position;
  photo: string | null;
  started: number | null;
  minutes: number;
  rating: number;
  tries: number;
  conversions: number;
  penalties: number;
  drop_goals: number;
}

export function top14Match(db: Db, id: number) {
  const m = get<RealMatchRow>(db, 'SELECT * FROM real_matches WHERE id = ?', [id]);
  if (!m) throw notFound('Match introuvable');
  const table = realTable(db);
  const order = (p: Position) => POSITIONS.indexOf(p);
  const side = (club: string) => {
    const players = all<RatedPlayer>(
      db,
      `SELECT p.id, p.first_name, p.last_name, p.position, ${photoSql('p')}, s.started, s.minutes, s.rating, s.tries, s.conversions, s.penalties, s.drop_goals
         FROM real_match_stats s JOIN real_players p ON p.id = s.player_id WHERE s.gameweek = ? AND p.club = ? AND s.minutes > 0`,
      [m.gameweek, club],
    ).sort((a, b) => (b.started ?? 1) - (a.started ?? 1) || order(a.position) - order(b.position) || b.rating - a.rating);
    const row = table.find((r) => r.club === club);
    return { rank: table.findIndex((r) => r.club === club) + 1 || null, form: row?.form ?? [], points: row?.points ?? 0, players };
  };
  const v = matchView(m);
  return { ...v, home: { ...v.home, ...side(m.home) }, away: { ...v.away, ...side(m.away) }, credits: CREDITS };
}

export function top14Club(db: Db, name: string) {
  const club = findClub(name);
  if (!club) throw notFound('Club introuvable');
  const table = realTable(db);
  const row = table.find((r) => r.club === club.name) ?? null;
  const players = all<{ position: Position; price: number }>(
    db,
    `SELECT p.id, p.first_name, p.last_name, p.position, p.price, p.nation, p.birth_date, p.caps, p.under20, p.arrived, p.previous_club, p.on_loan, p.unavailable, p.season_tries, p.season_points,
            ${photoSql('p')}, (SELECT ROUND(AVG(s.rating), 2) FROM real_match_stats s WHERE s.player_id = p.id AND s.minutes > 0) AS avg_rating,
            (SELECT COUNT(*) FROM real_match_stats s WHERE s.player_id = p.id AND s.minutes > 0) AS matches
       FROM real_players p WHERE p.club = ? AND p.active = 1 ORDER BY p.price DESC, p.last_name`,
    [club.name],
  ).sort((a, b) => POSITIONS.indexOf(a.position) - POSITIONS.indexOf(b.position) || b.price - a.price);
  const matches = all<RealMatchRow>(db, 'SELECT * FROM real_matches WHERE home = ? OR away = ? ORDER BY gameweek', [club.name, club.name]).map(matchView);
  return { club: club.name, full: club.full, colors: club.colors, rank: row ? table.indexOf(row) + 1 : null, row, players, matches, credits: CREDITS };
}

export const clubList = () => TOP14_CLUBS.map((c) => ({ name: c.name, full: c.full, colors: c.colors }));
