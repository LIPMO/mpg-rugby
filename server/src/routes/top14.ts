// Le vrai Top 14 dans l'appli, et sa gestion dans /admin.
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { all } from '../db.ts';
import { audit } from '../services/adminConsole.ts';
import { editRealMatch, saveSheet } from '../services/realStats.ts';
import { playerEverywhere } from '../services/stats.ts';
import { top14Club, top14Match, top14Overview, top14Round } from '../services/top14.ts';
import { syncAll, syncStatus, top14Enabled } from '../top14/sync.ts';
import { badRequest } from '../errors.ts';
import type { RouteModule } from './context.ts';

const id = z.coerce.number().int().positive();
const count = z.coerce.number().int().min(0).max(200).nullable().optional();

const line = z.object({
  nom: z.string().trim().min(2).max(80),
  titulaire: z.boolean(),
  minutes: z.number().int().min(0).max(100).optional(),
  essais: z.number().int().min(0).max(10).optional(),
  transformations: z.number().int().min(0).max(15).optional(),
  penalites: z.number().int().min(0).max(12).optional(),
  drops: z.number().int().min(0).max(6).optional(),
  jaunes: z.number().int().min(0).max(2).optional(),
  rouges: z.number().int().min(0).max(1).optional(),
});
export const sheetSchema = z.object({ domicile: z.array(line).min(15).max(23), exterieur: z.array(line).min(15).max(23) });

export const register: RouteModule = (app, { db, currentUser, requireAdmin, rateLimit }) => {
  app.get('/api/top14', async (req) => {
    currentUser(req);
    return top14Overview(db);
  });
  app.get('/api/top14/rounds/:number', async (req) => {
    currentUser(req);
    return top14Round(db, z.object({ number: id }).parse(req.params).number);
  });
  app.get('/api/top14/matches/:id', async (req) => {
    currentUser(req);
    return top14Match(db, z.object({ id }).parse(req.params).id);
  });
  app.get('/api/top14/clubs/:name', async (req) => {
    currentUser(req);
    return top14Club(db, z.object({ name: z.string().trim().min(2).max(60) }).parse(req.params).name);
  });
  app.get('/api/top14/players/:id', async (req) => playerEverywhere(db, currentUser(req).id, z.object({ id }).parse(req.params).id));

  const ipOf = (req: FastifyRequest) => (req.headers['cf-connecting-ip'] as string | undefined) ?? req.ip ?? null;
  app.get('/api/admin/top14', async (req) => {
    requireAdmin(req);
    return { ...syncStatus(db), rounds: all(db, 'SELECT DISTINCT gameweek AS number FROM real_matches ORDER BY gameweek').map((r) => (r as { number: number }).number), overview: top14Overview(db) };
  });
  app.get('/api/admin/top14/rounds/:number', async (req) => {
    requireAdmin(req);
    return top14Round(db, z.object({ number: id }).parse(req.params).number);
  });
  app.post('/api/admin/top14/sync', async (req) => {
    requireAdmin(req);
    if (!top14Enabled()) throw badRequest('La mise à jour automatique est coupée (TOP14_AUTO=false dans .env)');
    rateLimit(req, 'top14-sync', 10, 10 * 60_000);
    audit(db, 'Mise à jour du Top 14 demandée', null, null, ipOf(req));
    void syncAll(db);
    return { started: true };
  });
  app.patch('/api/admin/top14/matches/:id', async (req) => {
    requireAdmin(req);
    const { id: matchId } = z.object({ id }).parse(req.params);
    const body = z
      .union([
        z.object({ auto: z.literal(true) }),
        z.object({
          kickoff: z.string().max(40).nullable().optional(),
          status: z.enum(['scheduled', 'live', 'finished', 'postponed']).optional(),
          home_score: count, away_score: count, home_tries: count, away_tries: count,
        }),
      ])
      .parse(req.body);
    const m = editRealMatch(db, matchId, body);
    audit(db, 'auto' in body ? 'Match rendu à la mise à jour automatique' : 'Match du Top 14 corrigé', `${m.home} – ${m.away} (J${m.gameweek})`, 'auto' in body ? null : body, ipOf(req));
    return m;
  });
  app.post('/api/admin/top14/matches/:id/feuille', async (req) => {
    requireAdmin(req);
    const { id: matchId } = z.object({ id }).parse(req.params);
    const r = saveSheet(db, matchId, sheetSchema.parse(req.body));
    audit(db, 'Feuille de match enregistrée', `${r.match} (J${r.gameweek})`, { joueurs: r.rated, inconnus: r.unknown }, ipOf(req));
    return r;
  });
};
