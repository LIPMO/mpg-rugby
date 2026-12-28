// Jouer tout de suite : partie express, bots, draft, horloge du mercato, compo proposée.
import { z } from 'zod';
import { tx } from '../db.ts';
import { badRequest } from '../errors.ts';
import { addBots, removeBot } from '../services/bots.ts';
import { CLOCK_HOURS, setMercatoClock } from '../services/clock.ts';
import { expressDraft } from '../services/draft.ts';
import { postSystem } from '../services/feed.ts';
import { joinOpenLeague, leaveLeague, openLeagues, quickLeague, requireOwner, setLeagueOpen } from '../services/leagues.ts';
import { suggestLineup } from '../services/lineups.ts';
import type { RouteModule } from './context.ts';
import { plural } from '../text.ts';

const id = z.coerce.number().int().positive();
const league = z.object({ id });

export const register: RouteModule = (app, { db, currentUser, rateLimit }) => {
  app.post('/api/leagues/quick', async (req) => {
    const user = currentUser(req);
    rateLimit(req, 'quick', 10, 60 * 60 * 1000);
    const body = z
      .object({ teamName: z.string().trim().min(2, 'Nom d’équipe trop court').max(30), opponents: z.union([z.literal(1), z.literal(3), z.literal(5), z.literal(7)]).default(7) })
      .parse(req.body);
    return quickLeague(db, user.id, body.teamName, body.opponents);
  });

  app.get('/api/leagues/ouvertes', async (req) => ({ leagues: openLeagues(db, currentUser(req).id) }));

  app.post('/api/leagues/:id/rejoindre', async (req) => {
    const { id: leagueId } = league.parse(req.params);
    rateLimit(req, 'join', 30, 10 * 60 * 1000);
    const body = z.object({ teamName: z.string().trim().min(2, 'Nom d’équipe trop court').max(30) }).parse(req.body);
    return joinOpenLeague(db, currentUser(req).id, leagueId, body.teamName);
  });

  app.post('/api/leagues/:id/quitter', async (req) => leaveLeague(db, currentUser(req).id, league.parse(req.params).id));

  app.put('/api/leagues/:id/ouverte', async (req) => {
    const { open } = z.object({ open: z.boolean() }).parse(req.body);
    return setLeagueOpen(db, currentUser(req).id, league.parse(req.params).id, open);
  });

  app.post('/api/leagues/:id/bots', async (req) => {
    const { id: leagueId } = league.parse(req.params);
    const { count } = z.object({ count: z.number().int().min(1).max(7) }).parse(req.body);
    return addBots(db, currentUser(req).id, leagueId, count);
  });

  app.delete('/api/leagues/:id/bots/:memberId', async (req) => {
    const p = z.object({ id, memberId: id }).parse(req.params);
    return removeBot(db, currentUser(req).id, p.id, p.memberId);
  });

  app.post('/api/leagues/:id/draft', async (req) => {
    const { id: leagueId } = league.parse(req.params);
    const user = currentUser(req);
    return tx(db, () => {
      const { league: l } = requireOwner(db, user.id, leagueId);
      if (l.status !== 'mercato') throw badRequest('La draft express se fait avant le lancement de la saison');
      const d = expressDraft(db, leagueId);
      if (!d.players) throw badRequest('Tous les effectifs sont déjà complets');
      postSystem(db, leagueId, `⚡ Draft express ! ${d.players} joueurs répartis entre ${plural(d.members, 'équipe')}.\n${d.stars.map((s) => `• ${s.team} : ${s.player} en tête d’affiche`).join('\n')}`);
      return d;
    });
  });

  app.put('/api/leagues/:id/clock', async (req) => {
    const { id: leagueId } = league.parse(req.params);
    const { hours } = z.object({ hours: z.number().int().refine((h) => (CLOCK_HOURS as readonly number[]).includes(h), 'Durée non proposée') }).parse(req.body);
    return setMercatoClock(db, currentUser(req).id, leagueId, hours);
  });

  app.get('/api/leagues/:id/lineup/suggestion', async (req) => {
    const { id: leagueId } = league.parse(req.params);
    const { gameweek } = z.object({ gameweek: id }).parse(req.query);
    return { slots: suggestLineup(db, currentUser(req).id, leagueId, gameweek) };
  });
};
