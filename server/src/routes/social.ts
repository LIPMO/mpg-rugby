// Routes du Comptoir (chat, réactions, réponses, sondages, mentions) et des profils managers (écusson, devise, succès).
import { z } from 'zod';
import {
  closePoll,
  createPoll,
  listMessages,
  managerProfile,
  postMessage,
  REACTIONS,
  teamIdentities,
  toggleReaction,
  updateIdentity,
  votePoll,
} from '../services/social.ts';
import type { RouteModule } from './context.ts';

const id = z.coerce.number().int().positive();
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Couleur invalide (format #rrggbb)');

export const register: RouteModule = (app, ctx) => {
  const { db, currentUser } = ctx;

  app.get('/api/leagues/:id/messages', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const { after } = z.object({ after: z.coerce.number().int().min(0).optional() }).parse(req.query);
    return listMessages(db, currentUser(req).id, leagueId, after);
  });

  app.post('/api/leagues/:id/messages', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const body = z.object({ body: z.string().max(2000), replyTo: id.nullish() }).parse(req.body);
    return postMessage(db, currentUser(req).id, leagueId, body.body, body.replyTo ?? undefined);
  });

  app.post('/api/leagues/:id/messages/:messageId/reactions', async (req) => {
    const p = z.object({ id, messageId: id }).parse(req.params);
    const { emoji } = z.object({ emoji: z.enum(REACTIONS) }).parse(req.body);
    return toggleReaction(db, currentUser(req).id, p.id, p.messageId, emoji);
  });

  app.post('/api/leagues/:id/polls', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const body = z
      .object({
        question: z.string().trim().min(3, 'Question trop courte').max(200),
        options: z.array(z.string().max(60, 'Choix trop long (60 caractères max)')).min(2, 'Il faut au moins 2 choix').max(6, '6 choix maximum'),
      })
      .parse(req.body);
    return createPoll(db, currentUser(req).id, leagueId, body.question, body.options);
  });

  app.post('/api/leagues/:id/polls/:pollId/vote', async (req) => {
    const p = z.object({ id, pollId: id }).parse(req.params);
    const { option } = z.object({ option: z.number().int().min(0).max(5) }).parse(req.body);
    return votePoll(db, currentUser(req).id, p.id, p.pollId, option);
  });

  app.post('/api/leagues/:id/polls/:pollId/close', async (req) => {
    const p = z.object({ id, pollId: id }).parse(req.params);
    return closePoll(db, currentUser(req).id, p.id, p.pollId);
  });

  app.get('/api/leagues/:id/identities', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    return teamIdentities(db, currentUser(req).id, leagueId);
  });

  app.put('/api/leagues/:id/identity', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const body = z
      .object({
        badgeEmoji: z.string().trim().min(1, 'Choisis un emoji').max(16, 'Un seul emoji'),
        color1: color,
        color2: color,
        motto: z.string().max(80, 'Devise trop longue (80 caractères max)').default(''),
      })
      .parse(req.body);
    return updateIdentity(db, currentUser(req).id, leagueId, body);
  });

  app.get('/api/leagues/:id/members/:memberId/profile', async (req) => {
    const p = z.object({ id, memberId: id }).parse(req.params);
    return managerProfile(db, currentUser(req).id, p.id, p.memberId);
  });
};
