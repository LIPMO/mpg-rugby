// Pronos entre potes sur les vrais matchs du Top 14 : pour la gloire, sans argent.
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { upsertNotification } from './inbox.ts';
import { requireMembership } from './leagues.ts';
import { top14Round } from './top14.ts';

export const PRONO_POINTS = { result: 3, margin: 2, exact: 5, marginGap: 5 };

/** Bon vainqueur = 3 points, écart à 5 points près = +2, score exact = +5. */
const POINTS = `CASE WHEN m.status <> 'finished' OR m.home_score IS NULL THEN NULL
  WHEN SIGN(p.home_score - p.away_score) <> SIGN(m.home_score - m.away_score) THEN 0
  ELSE ${PRONO_POINTS.result}
    + (CASE WHEN ABS((p.home_score - p.away_score) - (m.home_score - m.away_score)) <= ${PRONO_POINTS.marginGap} THEN ${PRONO_POINTS.margin} ELSE 0 END)
    + (CASE WHEN p.home_score = m.home_score AND p.away_score = m.away_score THEN ${PRONO_POINTS.exact} ELSE 0 END) END`;

const FRIENDS = '(SELECT user_b FROM friendships WHERE user_a = ? UNION SELECT user_a FROM friendships WHERE user_b = ?)';

const isOpen = (m: { status: string; kickoff: string | null }) => m.status === 'scheduled' && (!m.kickoff || new Date(m.kickoff).getTime() > Date.now());

export function pronoRound(db: Db, userId: number, number: number) {
  const round = top14Round(db, number);
  const mine = new Map(
    all<{ match_id: number; home_score: number; away_score: number; points: number | null }>(
      db,
      `SELECT p.match_id, p.home_score, p.away_score, ${POINTS} AS points FROM pronos p JOIN real_matches m ON m.id = p.match_id WHERE p.user_id = ? AND m.gameweek = ?`,
      [userId, number],
    ).map((p) => [p.match_id, p]),
  );
  const crowd = new Map(
    all<{ match_id: number; n: number; home: number; draw: number }>(
      db,
      `SELECT p.match_id, COUNT(*) AS n, SUM(p.home_score > p.away_score) AS home, SUM(p.home_score = p.away_score) AS draw
         FROM pronos p JOIN real_matches m ON m.id = p.match_id WHERE m.gameweek = ? GROUP BY p.match_id`,
      [number],
    ).map((c) => [c.match_id, c]),
  );
  const friends = all<{ match_id: number; user_id: number; username: string; home_score: number; away_score: number; points: number | null }>(
    db,
    `SELECT p.match_id, u.id AS user_id, u.username, p.home_score, p.away_score, ${POINTS} AS points
       FROM pronos p JOIN real_matches m ON m.id = p.match_id JOIN users u ON u.id = p.user_id
      WHERE m.gameweek = ? AND p.user_id IN ${FRIENDS} ORDER BY points DESC, u.username COLLATE NOCASE`,
    [number, userId, userId],
  );
  return {
    ...round,
    scale: PRONO_POINTS,
    points: [...mine.values()].reduce((a, p) => a + (p.points ?? 0), 0),
    matches: round.matches.map((m) => {
      const open = isOpen(m);
      const p = mine.get(m.id);
      const c = crowd.get(m.id);
      return {
        ...m,
        open,
        prono: p ? { home: p.home_score, away: p.away_score, points: p.points } : null,
        // La tendance n'apparaît qu'après avoir joué, les pronos des potes qu'au coup d'envoi.
        crowd: c && (p || !open) ? { total: c.n, home: Math.round((c.home / c.n) * 100), draw: Math.round((c.draw / c.n) * 100), away: Math.round(((c.n - c.home - c.draw) / c.n) * 100) } : null,
        friends: open ? [] : friends.filter((f) => f.match_id === m.id).map((f) => ({ userId: f.user_id, username: f.username, home: f.home_score, away: f.away_score, points: f.points })),
      };
    }),
  };
}

export function savePronos(db: Db, userId: number, list: { matchId: number; home: number; away: number }[]) {
  return tx(db, () => insertPronos(db, userId, list));
}

function insertPronos(db: Db, userId: number, list: { matchId: number; home: number; away: number }[]) {
  let saved = 0;
  for (const p of list) {
    const m = get<{ id: number; home: string; away: string; status: string; kickoff: string | null }>(db, 'SELECT id, home, away, status, kickoff FROM real_matches WHERE id = ?', [p.matchId]);
    if (!m) throw notFound('Match introuvable');
    if (!isOpen(m)) {
      if (list.length === 1) throw badRequest(`Trop tard : ${m.home} – ${m.away} a commencé`);
      continue;
    }
    run(
      db,
      `INSERT INTO pronos (user_id, match_id, home_score, away_score) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id, match_id) DO UPDATE SET home_score = excluded.home_score, away_score = excluded.away_score, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`,
      [userId, p.matchId, p.home, p.away],
    );
    saved++;
  }
  return { saved };
}

/** Journée terminée : chacun reçoit le bilan de ses pronos. */
export function notifyPronos(db: Db, gameweek: number): number {
  const rows = all<{ user_id: number; points: number; good: number; played: number }>(
    db,
    `SELECT p.user_id, SUM(${POINTS}) AS points, SUM((${POINTS}) > 0) AS good, COUNT(*) AS played
       FROM pronos p JOIN real_matches m ON m.id = p.match_id JOIN users u ON u.id = p.user_id
      WHERE m.gameweek = ? AND m.status = 'finished' AND u.suspended = 0 GROUP BY p.user_id ORDER BY points DESC`,
    [gameweek],
  );
  for (const r of rows) {
    const rank = rows.filter((x) => x.points > r.points).length + 1;
    upsertNotification(db, r.user_id, {
      kind: 'prono_result',
      title: `🔮 Pronos J${gameweek} : ${r.points} point${r.points > 1 ? 's' : ''}`,
      body: `${r.good}/${r.played} bon${r.good > 1 ? 's' : ''} vainqueur${r.good > 1 ? 's' : ''}${rows.length > 1 ? `, ${rank === 1 ? '1er' : `${rank}e`} sur ${rows.length}` : ''}.`,
      link: `/pronos?round=${gameweek}`,
    });
  }
  return rows.length;
}

export type Scope = 'tous' | 'amis' | number;

/** Classement des pronostiqueurs : tout le monde, mes potes, ou une ligue. */
export function pronoRanking(db: Db, userId: number, scope: Scope, gameweek?: number) {
  const where = ["m.status = 'finished'", 'u.suspended = 0'];
  const params: number[] = [];
  if (gameweek) {
    where.push('m.gameweek = ?');
    params.push(gameweek);
  }
  if (scope === 'amis') {
    where.push(`(p.user_id = ? OR p.user_id IN ${FRIENDS})`);
    params.push(userId, userId, userId);
  } else if (typeof scope === 'number') {
    requireMembership(db, userId, scope);
    where.push('p.user_id IN (SELECT user_id FROM league_members WHERE league_id = ?)');
    params.push(scope);
  }
  const rows = all<{ user_id: number; username: string; points: number; played: number; good: number; exact: number }>(
    db,
    `SELECT u.id AS user_id, u.username, SUM(${POINTS}) AS points, COUNT(*) AS played, SUM((${POINTS}) > 0) AS good, SUM((${POINTS}) >= ${PRONO_POINTS.result + PRONO_POINTS.exact}) AS exact
       FROM pronos p JOIN real_matches m ON m.id = p.match_id JOIN users u ON u.id = p.user_id
      WHERE ${where.join(' AND ')} GROUP BY u.id ORDER BY points DESC, exact DESC, good DESC, u.username COLLATE NOCASE`,
    params,
  ).map((r, i) => ({ rank: i + 1, userId: r.user_id, username: r.username, points: r.points, played: r.played, good: r.good, exact: r.exact, me: r.user_id === userId }));
  return { total: rows.length, me: rows.find((r) => r.me) ?? null, rows: rows.slice(0, 50) };
}
