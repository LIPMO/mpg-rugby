// Fiches joueurs et statistiques de ligue (calculées à partir des feuilles de match enregistrées).
import { all, type Db, get } from '../db.ts';
import { notFound } from '../errors.ts';
import { RULES } from '../rules/constants.ts';
import type { MatchResult } from '../rules/scoring.ts';
import { requireMembership } from './leagues.ts';

const realPoints = (s: { tries: number; conversions: number; penalties: number; drop_goals: number }) =>
  s.tries * RULES.TRY_POINTS + s.conversions * RULES.CONVERSION_POINTS + s.penalties * RULES.PENALTY_POINTS + s.drop_goals * RULES.DROP_POINTS;

/** Fiche d'un joueur réel, vue depuis une ligue (propriétaire, enchère en cours, historique de notes). */
export function playerDetail(db: Db, userId: number, leagueId: number, playerId: number) {
  const { league, member } = requireMembership(db, userId, leagueId);
  const player = get<{ id: number; first_name: string; last_name: string; club: string; position: string; price: number; active: number }>(
    db,
    'SELECT * FROM real_players WHERE id = ?',
    [playerId],
  );
  if (!player) throw notFound('Joueur introuvable');
  const owner = get<{ member_id: number; team_name: string; paid: number }>(
    db,
    `SELECT m.id AS member_id, m.team_name, r.price AS paid FROM league_rosters r JOIN league_members m ON m.id = r.member_id
      WHERE r.league_id = ? AND r.player_id = ?`,
    [leagueId, playerId],
  );
  const myBid = get<{ id: number; amount: number }>(
    db,
    "SELECT id, amount FROM mercato_bids WHERE member_id = ? AND player_id = ? AND round = ? AND status = 'pending'",
    [member.id, playerId, league.mercato_round],
  );
  const history = all<{ gameweek: number; label: string; minutes: number; rating: number; tries: number; conversions: number; penalties: number; drop_goals: number }>(
    db,
    `SELECT s.gameweek, g.label, s.minutes, s.rating, s.tries, s.conversions, s.penalties, s.drop_goals
       FROM real_match_stats s JOIN gameweeks g ON g.number = s.gameweek WHERE s.player_id = ? ORDER BY s.gameweek DESC`,
    [playerId],
  ).map((h) => ({ ...h, points: realPoints(h) }));
  const played = history.filter((h) => h.minutes > 0);
  const avg = played.length ? played.reduce((a, h) => a + h.rating, 0) / played.length : null;
  const last3 = played.slice(0, 3);
  return {
    player,
    owner: owner ? { ...owner, mine: owner.member_id === member.id } : null,
    myBid: myBid ?? null,
    summary: {
      matches: played.length,
      averageRating: avg === null ? null : Math.round(avg * 100) / 100,
      form: last3.length ? Math.round((last3.reduce((a, h) => a + h.rating, 0) / last3.length) * 100) / 100 : null,
      tries: played.reduce((a, h) => a + h.tries, 0),
      points: played.reduce((a, h) => a + h.points, 0),
      minutes: played.reduce((a, h) => a + h.minutes, 0),
    },
    history,
  };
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
