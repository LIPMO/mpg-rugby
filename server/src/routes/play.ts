// Le direct, les pronos, les duels express et les jeux de comptoir.
import { z } from 'zod';
import { all } from '../db.ts';
import { ALL_SLOTS, CARDS } from '../rules/constants.ts';
import { arcadeHome, type Game, GAMES, quiz, ranking, saveScore } from '../services/arcade.ts';
import { duelHome, duelView, type Level, LEVELS, newDuel, playDuel } from '../services/duels.ts';
import { myLive } from '../services/live.ts';
import { pronoRanking, pronoRound, savePronos } from '../services/pronos.ts';
import { currentRound } from '../services/top14.ts';
import type { RouteModule } from './context.ts';

const id = z.coerce.number().int().positive();
const points = z.number().int().min(0).max(120);
const game = z.enum(Object.keys(GAMES) as [Game, ...Game[]]);

export const register: RouteModule = (app, { db, currentUser, rateLimit }) => {
  // ---------------------------------------------------------------- Direct
  app.get('/api/live', async (req) => ({ duels: myLive(db, currentUser(req).id) }));

  // ---------------------------------------------------------------- Pronos
  app.get('/api/pronos', async (req) => {
    const user = currentUser(req);
    const { round } = z.object({ round: id.optional() }).parse(req.query);
    return pronoRound(db, user.id, round ?? currentRound(db));
  });
  app.put('/api/pronos', async (req) => {
    const user = currentUser(req);
    const body = z.object({ pronos: z.array(z.object({ matchId: id, home: points, away: points })).min(1).max(14) }).parse(req.body);
    return savePronos(db, user.id, body.pronos);
  });
  app.get('/api/pronos/classement', async (req) => {
    const user = currentUser(req);
    const q = z.object({ scope: z.union([z.enum(['tous', 'amis']), id]).default('tous'), round: id.optional() }).parse(req.query);
    return {
      ...pronoRanking(db, user.id, q.scope, q.round),
      leagues: all<{ id: number; name: string }>(db, 'SELECT l.id, l.name FROM leagues l JOIN league_members m ON m.league_id = l.id WHERE m.user_id = ? ORDER BY l.name', [user.id]),
    };
  });

  // ---------------------------------------------------------------- Duel express
  app.get('/api/duels', async (req) => duelHome(db, currentUser(req).id));
  app.post('/api/duels', async (req) => {
    const user = currentUser(req);
    rateLimit(req, 'duel', 40, 10 * 60_000);
    const { level } = z.object({ level: z.enum(Object.keys(LEVELS) as [Level, ...Level[]]) }).parse(req.body);
    return newDuel(db, user.id, level);
  });
  app.get('/api/duels/:id', async (req) => duelView(db, currentUser(req).id, z.object({ id }).parse(req.params).id));
  app.post('/api/duels/:id/jouer', async (req) => {
    const user = currentUser(req);
    const { id: duelId } = z.object({ id }).parse(req.params);
    const body = z.object({ slots: z.record(z.string(), z.number().int().positive().nullable()), card: z.enum(CARDS).nullable().default(null) }).parse(req.body);
    if (Object.keys(body.slots).length > ALL_SLOTS.length) body.slots = Object.fromEntries(Object.entries(body.slots).slice(0, ALL_SLOTS.length));
    return playDuel(db, user.id, duelId, body.slots, body.card);
  });

  // ---------------------------------------------------------------- Jeux de comptoir
  app.get('/api/jeux', async (req) => ({ games: arcadeHome(db, currentUser(req).id) }));
  app.get('/api/jeux/quiz/questions', async (req) => {
    currentUser(req);
    rateLimit(req, 'quiz', 40, 10 * 60_000);
    return { questions: quiz(db, 40) };
  });
  app.get('/api/jeux/:game', async (req) => {
    const user = currentUser(req);
    const p = z.object({ game }).parse(req.params);
    const q = z.object({ period: z.enum(['semaine', 'toujours']).default('semaine'), amis: z.enum(['0', '1']).default('0') }).parse(req.query);
    return ranking(db, user.id, p.game, q.period, q.amis === '1');
  });
  app.post('/api/jeux/:game', async (req) => {
    const user = currentUser(req);
    rateLimit(req, 'jeu', 60, 10 * 60_000);
    const p = z.object({ game }).parse(req.params);
    const body = z.object({ score: z.number().int().min(0).max(100_000), seconds: z.number().min(0).max(7200) }).parse(req.body);
    return saveScore(db, user.id, p.game, body.score, body.seconds);
  });
};
