// Mises à jour du serveur depuis l'appli (mode développeur) ou la page admin.
// GET  /api/admin/maj → version du serveur, dernier commit sur GitHub, dernière APK publiée, demande en cours.
// POST /api/admin/maj → demande une mise à jour (prise en charge par l'hôte dans la minute).
import type { FastifyInstance } from 'fastify';
import { ADMIN } from '../services/journal.ts';
import { majStatus, requestMaj } from '../services/maj.ts';
import type { RouteContext } from './context.ts';

export function register(app: FastifyInstance, ctx: RouteContext) {
  app.get('/api/admin/maj', async (req) => {
    ctx.requireAdmin(req);
    return majStatus((req.query as { rafraichir?: string }).rafraichir === '1');
  });

  app.post('/api/admin/maj', async (req) => {
    ctx.requireAdmin(req);
    ctx.rateLimit(req, 'maj', 6, 10 * 60 * 1000);
    return requestMaj(ctx.db, ADMIN, (req.headers['cf-connecting-ip'] as string | undefined) ?? req.ip);
  });
}
