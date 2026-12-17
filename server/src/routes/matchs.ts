// Routes « Compo & matchs » (v0.4) : modèles de compo, avertissements, infos de l'écran compo,
// compléments de la feuille de match et réactions emoji.
import { z } from 'zod';
import {
  checkLineup,
  deleteTemplate,
  fixtureExtras,
  lineupInsights,
  listTemplates,
  REACTIONS,
  reactToFixture,
  saveTemplate,
} from '../services/matchs.ts';
import type { RouteModule } from './context.ts';

const id = z.coerce.number().int().positive();
const slots = z.record(z.string(), z.number().int().positive().nullable());

export const register: RouteModule = (app, ctx) => {
  const { db, currentUser } = ctx;

  // ---------- Modèles de compo ----------
  app.get('/api/leagues/:id/lineup/templates', async (req) => {
    const p = z.object({ id }).parse(req.params);
    return listTemplates(db, currentUser(req).id, p.id);
  });

  app.post('/api/leagues/:id/lineup/templates', async (req) => {
    const p = z.object({ id }).parse(req.params);
    const body = z
      .object({ name: z.string().trim().min(1, 'Donne un nom à ton modèle').max(30, 'Nom du modèle : 30 caractères maximum'), slots })
      .parse(req.body);
    return saveTemplate(db, currentUser(req).id, p.id, body.name, body.slots);
  });

  app.delete('/api/leagues/:id/lineup/templates/:templateId', async (req) => {
    const p = z.object({ id, templateId: id }).parse(req.params);
    return deleteTemplate(db, currentUser(req).id, p.id, p.templateId);
  });

  // ---------- Écran compo ----------
  app.post('/api/leagues/:id/lineup/check', async (req) => {
    const p = z.object({ id }).parse(req.params);
    const body = z.object({ slots }).parse(req.body);
    return checkLineup(db, currentUser(req).id, p.id, body.slots);
  });

  app.get('/api/leagues/:id/lineup/insights', async (req) => {
    const p = z.object({ id }).parse(req.params);
    const q = z.object({ gameweek: id }).parse(req.query);
    return lineupInsights(db, currentUser(req).id, p.id, q.gameweek);
  });

  // ---------- Feuille de match ----------
  app.get('/api/leagues/:id/fixtures/:fixtureId/extras', async (req) => {
    const p = z.object({ id, fixtureId: id }).parse(req.params);
    return fixtureExtras(db, currentUser(req).id, p.id, p.fixtureId);
  });

  app.put('/api/leagues/:id/fixtures/:fixtureId/reaction', async (req) => {
    const p = z.object({ id, fixtureId: id }).parse(req.params);
    const body = z.object({ emoji: z.enum(REACTIONS).nullable() }).parse(req.body);
    return reactToFixture(db, currentUser(req).id, p.id, p.fixtureId, body.emoji);
  });
};
