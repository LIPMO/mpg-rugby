// Duel express : une équipe tirée au sort, une vraie journée passée du Top 14, un match en deux minutes.
import { randomInt } from 'node:crypto';
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { autoLineup, type Candidate } from '../rules/autoLineup.ts';
import { ALL_SLOTS, type Card, CARDS, type Position, SLOT_POSITIONS } from '../rules/constants.ts';
import { computeMatch, type MatchResult, type TeamResult } from '../rules/scoring.ts';
import { BOT_TEAMS } from './bots.ts';
import { draftTeams, type PoolPlayer } from './draft.ts';
import { loadPlayers, loadStats } from './live.ts';
import { photoMap, photoSql } from './photos.ts';

/** `flair` : part de la vraie journée que le banc adverse a sentie venir en faisant sa compo (négatif : il se trompe). */
export const LEVELS = {
  facile: { mine: 460, bot: 280, points: 1, flair: -0.35 },
  normal: { mine: 400, bot: 380, points: 2, flair: 0 },
  costaud: { mine: 360, bot: 480, points: 3, flair: 0.5 },
} as const;
export type Level = keyof typeof LEVELS;

/** Duels joués par jour qui comptent au classement (les suivants sont pour le plaisir). */
export const DAILY = 10;

interface DuelRow {
  id: number;
  user_id: number;
  level: Level;
  gameweek: number;
  squad: string;
  bot: string;
  slots: string | null;
  card: Card | null;
  my_score: number | null;
  bot_score: number | null;
  outcome: string | null;
  points: number;
  result: string | null;
  created_at: string;
  played_at: string | null;
}

interface BotSide {
  name: string;
  emoji: string;
  colors: [string, string];
  slots: Record<string, number | null>;
  card: Card | null;
}

/** Forme d'un joueur avant la journée du duel : ce que le manager a le droit de savoir. */
function formBefore(db: Db, ids: number[], gameweek: number): Map<number, { rating: number | null; played: number; rounds: number }> {
  const marks = ids.map(() => '?').join(',');
  const rounds = get<{ n: number }>(db, 'SELECT COUNT(DISTINCT gameweek) AS n FROM real_match_stats WHERE gameweek < ? AND gameweek >= ? - 5', [gameweek, gameweek])!.n;
  const rows = all<{ player_id: number; rating: number; played: number }>(
    db,
    `SELECT player_id, AVG(rating) AS rating, COUNT(*) AS played FROM real_match_stats
      WHERE minutes > 0 AND gameweek < ? AND gameweek >= ? - 5 AND player_id IN (${marks}) GROUP BY player_id`,
    [gameweek, gameweek, ...ids],
  );
  const out = new Map(ids.map((i) => [i, { rating: null as number | null, played: 0, rounds }]));
  for (const r of rows) out.set(r.player_id, { rating: Math.round(r.rating * 10) / 10, played: r.played, rounds });
  return out;
}

function candidates(db: Db, players: PoolPlayer[], gameweek: number): Candidate[] {
  const form = formBefore(db, players.map((p) => p.id), gameweek);
  return players.map((p) => {
    const f = form.get(p.id)!;
    const base = 4.5 + Math.min(p.price, 50) / 25;
    if (!f.rounds) return { id: p.id, position: p.position, value: base };
    const share = f.played / f.rounds;
    return { id: p.id, position: p.position, value: (f.rating ?? base) * share + 3 * (1 - share) };
  });
}

/** Prépare un duel : deux effectifs équilibrés sur une vraie journée déjà jouée. */
export function newDuel(db: Db, userId: number, level: Level) {
  return tx(db, () => {
    const rounds = all<{ gameweek: number }>(db, 'SELECT gameweek FROM real_match_stats WHERE minutes > 0 GROUP BY gameweek HAVING COUNT(*) >= 200 ORDER BY gameweek').map((r) => r.gameweek);
    if (!rounds.length) throw badRequest('Le duel express ouvrira dès qu’une journée du Top 14 aura été jouée');
    // La première journée n'a pas de forme avant elle : on l'évite tant que d'autres existent.
    const usable = rounds.length > 1 ? rounds.slice(1) : rounds;
    const gameweek = usable[randomInt(usable.length)];
    const pool = all<PoolPlayer>(db, 'SELECT id, position, price FROM real_players WHERE active = 1');
    const budget = LEVELS[level];
    const teams = draftTeams(pool, [
      { id: 1, budget: budget.mine / 0.8, have: [] },
      { id: 2, budget: budget.bot / 0.8, have: [] },
    ]);
    const mine = teams.get(1)!;
    const other = teams.get(2)!;
    const t = BOT_TEAMS[randomInt(BOT_TEAMS.length)];
    const real = loadStats(db, gameweek);
    const { flair } = LEVELS[level];
    const bot: BotSide = {
      name: t.name, emoji: t.emoji, colors: t.colors,
      slots: autoLineup(candidates(db, other, gameweek).map((c) => ({ ...c, value: c.value + flair * ((real.get(c.id)?.rating ?? 2) - 6) }))),
      card: level === 'facile' ? null : CARDS.filter((c) => c !== 'troisieme_mi_temps')[randomInt(CARDS.length - 1)],
    };
    // Un seul duel en préparation à la fois.
    run(db, 'DELETE FROM express_duels WHERE user_id = ? AND played_at IS NULL', [userId]);
    const { lastId } = run(db, 'INSERT INTO express_duels (user_id, level, gameweek, squad, bot) VALUES (?, ?, ?, ?, ?)', [
      userId, level, gameweek, JSON.stringify(mine.map((p) => p.id)), JSON.stringify(bot),
    ]);
    return duelView(db, userId, lastId);
  });
}

const rowOf = (db: Db, userId: number, id: number) => {
  const d = get<DuelRow>(db, 'SELECT * FROM express_duels WHERE id = ? AND user_id = ?', [id, userId]);
  if (!d) throw notFound('Duel introuvable');
  return d;
};

export function duelView(db: Db, userId: number, id: number) {
  const d = rowOf(db, userId, id);
  const bot = JSON.parse(d.bot) as BotSide;
  const ids = JSON.parse(d.squad) as number[];
  const form = formBefore(db, ids, d.gameweek);
  const squad = all<{ id: number; first_name: string; last_name: string; position: Position; club: string; price: number; photo: string | null }>(
    db,
    `SELECT p.id, p.first_name, p.last_name, p.position, p.club, p.price, ${photoSql('p')} FROM real_players p WHERE p.id IN (${ids.map(() => '?').join(',')})`,
    ids,
  ).map((p) => ({ ...p, form: form.get(p.id)!.rating, played: form.get(p.id)!.played, rounds: form.get(p.id)!.rounds }));
  return {
    id: d.id,
    level: d.level,
    stake: LEVELS[d.level].points,
    played: !!d.played_at,
    // La journée reste secrète tant que le duel n'est pas joué.
    gameweek: d.played_at ? d.gameweek : null,
    opponent: { name: bot.name, emoji: bot.emoji, colors: bot.colors },
    squad,
    suggestion: d.played_at ? null : autoLineup(candidates(db, squad, d.gameweek)),
    slots: d.slots ? (JSON.parse(d.slots) as Record<string, number | null>) : null,
    card: d.card,
    outcome: d.outcome,
    points: d.points,
    result: d.result ? withPhotos(db, JSON.parse(d.result) as MatchResult) : null,
  };
}

function withPhotos(db: Db, r: MatchResult): MatchResult {
  const photos = photoMap(db);
  const view = (t: TeamResult): TeamResult => ({ ...t, players: t.players.map((p) => ({ ...p, photo: p.playerId ? (photos.get(p.playerId) ?? null) : null })) });
  return { ...r, home: view(r.home), away: view(r.away) };
}

export function playDuel(db: Db, userId: number, id: number, slots: Record<string, number | null>, card: Card | null) {
  return tx(db, () => {
    const d = rowOf(db, userId, id);
    if (d.played_at) throw badRequest('Ce duel est déjà joué');
    const squad = new Set(JSON.parse(d.squad) as number[]);
    const players = loadPlayers(db);
    const used = new Set<number>();
    const clean: Record<number, number | null> = {};
    for (const [key, playerId] of Object.entries(slots)) {
      const slot = Number(key);
      if (!(ALL_SLOTS as readonly number[]).includes(slot)) throw badRequest(`Numéro inconnu : ${key}`);
      if (!playerId) continue;
      if (!squad.has(playerId)) throw badRequest('Ce joueur n’est pas dans ton équipe du jour');
      if (used.has(playerId)) throw badRequest('Un joueur ne peut porter qu’un seul numéro');
      const position = players.get(playerId)?.position;
      if (slot <= 15 && (!position || !SLOT_POSITIONS[slot].includes(position))) throw badRequest(`${players.get(playerId)?.name ?? 'Ce joueur'} ne peut pas porter le n°${slot}`);
      used.add(playerId);
      clean[slot] = playerId;
    }
    if (used.size < 11) throw badRequest('Il faut au moins 11 joueurs sur la feuille');
    if (card === 'troisieme_mi_temps') throw badRequest('La Troisième Mi-Temps ne sert qu’en championnat');
    const bot = JSON.parse(d.bot) as BotSide;
    const r = computeMatch({ slots: clean, card }, { slots: bot.slots, card: bot.card }, players, loadStats(db, d.gameweek));
    const outcome = r.winner === 'home' ? 'victoire' : r.winner === 'away' ? 'défaite' : 'nul';
    const today = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM express_duels WHERE user_id = ? AND played_at >= strftime('%Y-%m-%dT00:00:00Z','now')", [userId])!.n;
    const ranked = today < DAILY;
    const points = !ranked ? 0 : outcome === 'victoire' ? LEVELS[d.level].points : outcome === 'nul' ? 1 : 0;
    run(
      db,
      "UPDATE express_duels SET slots = ?, card = ?, my_score = ?, bot_score = ?, outcome = ?, points = ?, result = ?, played_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?",
      [JSON.stringify(clean), card, r.home.score, r.away.score, outcome, points, JSON.stringify(r), id],
    );
    // On garde les 30 dernières feuilles de match ; les scores restent.
    run(db, 'UPDATE express_duels SET result = NULL WHERE user_id = ? AND result IS NOT NULL AND id NOT IN (SELECT id FROM express_duels WHERE user_id = ? AND result IS NOT NULL ORDER BY id DESC LIMIT 30)', [userId, userId]);
    return { ...duelView(db, userId, id), ranked, left: Math.max(0, DAILY - today - 1) };
  });
}

/** Mon tableau de chasse et le classement du mois. */
export function duelHome(db: Db, userId: number) {
  const month = new Date().toISOString().slice(0, 7);
  const mine = get<{ played: number; wins: number | null; draws: number | null; points: number | null }>(
    db,
    "SELECT COUNT(*) AS played, SUM(outcome = 'victoire') AS wins, SUM(outcome = 'nul') AS draws, SUM(points) AS points FROM express_duels WHERE user_id = ? AND played_at IS NOT NULL",
    [userId],
  )!;
  const outcomes = all<{ outcome: string }>(db, 'SELECT outcome FROM express_duels WHERE user_id = ? AND played_at IS NOT NULL ORDER BY id DESC LIMIT 200', [userId]).map((r) => r.outcome);
  const stop = outcomes.findIndex((o) => o !== 'victoire');
  const ranking = all<{ user_id: number; username: string; points: number; wins: number; played: number }>(
    db,
    `SELECT u.id AS user_id, u.username, SUM(d.points) AS points, SUM(d.outcome = 'victoire') AS wins, COUNT(*) AS played FROM express_duels d JOIN users u ON u.id = d.user_id
      WHERE d.played_at >= ? AND u.suspended = 0 GROUP BY u.id ORDER BY points DESC, wins DESC, played, u.username COLLATE NOCASE`,
    [`${month}-01`],
  ).map((r, i) => ({ rank: i + 1, userId: r.user_id, username: r.username, points: r.points, wins: r.wins, played: r.played, me: r.user_id === userId }));
  const pending = get<{ id: number }>(db, 'SELECT id FROM express_duels WHERE user_id = ? AND played_at IS NULL ORDER BY id DESC LIMIT 1', [userId]);
  const today = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM express_duels WHERE user_id = ? AND played_at >= strftime('%Y-%m-%dT00:00:00Z','now')", [userId])!.n;
  return {
    available: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_match_stats WHERE minutes > 0')!.n > 0,
    levels: Object.fromEntries(Object.entries(LEVELS).map(([k, l]) => [k, { points: l.points }])),
    left: Math.max(0, DAILY - today),
    me: { played: mine.played, wins: mine.wins ?? 0, draws: mine.draws ?? 0, losses: mine.played - (mine.wins ?? 0) - (mine.draws ?? 0), points: mine.points ?? 0, streak: stop < 0 ? outcomes.length : stop, rank: ranking.find((r) => r.me)?.rank ?? null },
    pending: pending?.id ?? null,
    ranking: ranking.slice(0, 20),
    recent: all<DuelRow>(db, 'SELECT * FROM express_duels WHERE user_id = ? AND played_at IS NOT NULL ORDER BY id DESC LIMIT 10', [userId]).map((d) => {
      const bot = JSON.parse(d.bot) as BotSide;
      return { id: d.id, level: d.level, opponent: bot.name, emoji: bot.emoji, myScore: d.my_score, botScore: d.bot_score, outcome: d.outcome, points: d.points, gameweek: d.gameweek, playedAt: d.played_at, sheet: !!d.result };
    }),
  };
}
