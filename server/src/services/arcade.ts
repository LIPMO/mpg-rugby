// Jeux de comptoir : meilleurs scores des mini-jeux, et questions du quiz.
import { all, type Db, get, run } from '../db.ts';
import { badRequest } from '../errors.ts';
import { photoSql } from './photos.ts';
import { shuffle } from './draft.ts';

/** Score maximal crédible par jeu, et durée minimale d'une partie (secondes par point). */
export const GAMES = {
  transfo: { max: 400, pace: 0.15 },
  saucisson: { max: 1000, pace: 0.004 },
  pingpong: { max: 2000, pace: 0.1 },
  quiz: { max: 60, pace: 0.4 },
} as const;
export type Game = keyof typeof GAMES;

const day = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

/** Lundi de la semaine en cours (UTC). */
export function weekStart(now = Date.now()): string {
  const d = new Date(now);
  return day(now - ((d.getUTCDay() + 6) % 7) * 86_400_000);
}

export function saveScore(db: Db, userId: number, game: Game, score: number, seconds: number) {
  const g = GAMES[game];
  if (score > g.max || seconds < score * g.pace) throw badRequest('Score refusé : trop beau pour être vrai');
  const before = get<{ best: number | null }>(db, 'SELECT MAX(score) AS best FROM arcade_scores WHERE user_id = ? AND game = ?', [userId, game])!.best ?? 0;
  run(
    db,
    `INSERT INTO arcade_scores (user_id, game, day, score) VALUES (?, ?, ?, ?)
     ON CONFLICT (user_id, game, day) DO UPDATE SET score = MAX(score, excluded.score), plays = plays + 1`,
    [userId, game, day(), score],
  );
  return { best: Math.max(before, score), record: score > before, ranking: ranking(db, userId, game, 'semaine') };
}

export type Period = 'semaine' | 'toujours';

export function ranking(db: Db, userId: number, game: Game, period: Period, friendsOnly = false) {
  const params: (string | number)[] = [game];
  let where = '';
  if (period === 'semaine') {
    where += ' AND s.day >= ?';
    params.push(weekStart());
  }
  if (friendsOnly) {
    where += ' AND (s.user_id = ? OR s.user_id IN (SELECT user_b FROM friendships WHERE user_a = ? UNION SELECT user_a FROM friendships WHERE user_b = ?))';
    params.push(userId, userId, userId);
  }
  const rows = all<{ user_id: number; username: string; score: number }>(
    db,
    `SELECT u.id AS user_id, u.username, MAX(s.score) AS score FROM arcade_scores s JOIN users u ON u.id = s.user_id
      WHERE s.game = ? AND u.suspended = 0 ${where} GROUP BY u.id ORDER BY score DESC, MIN(s.created_at) LIMIT 500`,
    params,
  ).map((r, i) => ({ rank: i + 1, userId: r.user_id, username: r.username, score: r.score, me: r.user_id === userId }));
  return { total: rows.length, me: rows.find((r) => r.me) ?? null, rows: rows.slice(0, 20) };
}

export function arcadeHome(db: Db, userId: number) {
  return Object.fromEntries(
    (Object.keys(GAMES) as Game[]).map((g) => {
      const week = ranking(db, userId, g, 'semaine');
      return [
        g,
        {
          best: get<{ b: number | null }>(db, 'SELECT MAX(score) AS b FROM arcade_scores WHERE user_id = ? AND game = ?', [userId, g])!.b,
          rank: week.me?.rank ?? null,
          players: week.total,
          leader: week.rows[0] ? { username: week.rows[0].username, score: week.rows[0].score } : null,
        },
      ];
    }),
  );
}

interface QuizPlayer {
  id: number;
  first_name: string;
  last_name: string;
  club: string;
  position: string;
  photo: string | null;
  nation: string | null;
}

export interface Question {
  kind: 'club' | 'nom' | 'poste' | 'nation';
  text: string;
  player: { id: number; name: string; club: string; photo: string | null };
  choices: string[];
  answer: number;
}

const POSITION_NAMES: Record<string, string> = {
  PIL: 'Pilier', TAL: 'Talonneur', '2L': 'Deuxième ligne', '3L': 'Troisième ligne', DM: 'Demi de mêlée', DO: 'Demi d’ouverture', CEN: 'Centre', AIL: 'Ailier', ARR: 'Arrière',
};

/** Questions tirées des vrais effectifs, des joueurs connus d'abord. */
export function quiz(db: Db, count: number): Question[] {
  const pool = all<QuizPlayer>(
    db,
    `SELECT p.id, p.first_name, p.last_name, p.club, p.position, p.nation, ${photoSql('p')} FROM real_players p WHERE p.active = 1 ORDER BY p.price DESC LIMIT 260`,
  );
  if (pool.length < 8) throw badRequest('Pas assez de joueurs pour lancer le quiz');
  const photos = pool.filter((p) => p.photo);
  const clubs = [...new Set(pool.map((p) => p.club))];
  const nations = [...new Set(pool.map((p) => p.nation).filter((n): n is string => !!n))];
  const out: Question[] = [];
  const seen = new Set<number>();
  // Du plus connu au moins connu : ça se corse au fil des questions.
  for (let i = 0; i < count; i++) {
    const kinds: Question['kind'][] = ['club', 'poste', ...(photos.length >= 8 ? (['nom', 'nom'] as const) : []), ...(nations.length >= 4 ? (['nation'] as const) : [])];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const from = (kind === 'nom' ? photos : kind === 'nation' ? pool.filter((p) => p.nation) : pool).filter((p) => !seen.has(p.id));
    if (!from.length) break;
    const p = from[Math.floor(Math.random() * Math.min(from.length, 40 + i * 12))];
    seen.add(p.id);
    const name = `${p.first_name} ${p.last_name}`;
    const right = kind === 'club' ? p.club : kind === 'poste' ? POSITION_NAMES[p.position] : kind === 'nation' ? p.nation! : name;
    const wrong =
      kind === 'club' ? clubs
      : kind === 'poste' ? Object.values(POSITION_NAMES)
      : kind === 'nation' ? nations
      : photos.filter((x) => x.position === p.position || x.club === p.club).map((x) => `${x.first_name} ${x.last_name}`);
    const others = shuffle([...new Set(wrong)].filter((w) => w !== right)).slice(0, 3);
    const choices = shuffle([right, ...others]);
    out.push({
      kind,
      text: { club: `Où joue ${name} ?`, nom: 'Qui est ce joueur ?', poste: `À quel poste joue ${name} (${p.club}) ?`, nation: `Pour quel pays joue ${name} ?` }[kind],
      player: { id: p.id, name, club: p.club, photo: p.photo },
      choices,
      answer: choices.indexOf(right),
    });
  }
  return out;
}
