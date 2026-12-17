// Routes v0.4 « Stats, records & saisons » : équipe type, évolution du classement, records,
// classements individuels, stats par manager, partage du classement, palmarès et nouvelle saison.
import { z } from 'zod';
import { startNewSeason, seasonHistory } from '../services/seasons.ts';
import { leagueLeaders, leagueRecords, managerStats, rankingHistory, standingsShareText, teamOfTheWeek } from '../services/stats.ts';
import type { RouteModule } from './context.ts';

const id = z.coerce.number().int().positive();
const leagueParams = z.object({ id });

export const register: RouteModule = (app, ctx) => {
  app.get('/api/leagues/:id/stats/team-of-week', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    const q = z.object({ gameweek: id.optional() }).parse(req.query);
    return teamOfTheWeek(ctx.db, ctx.currentUser(req).id, leagueId, q.gameweek);
  });

  app.get('/api/leagues/:id/stats/ranking-history', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    return rankingHistory(ctx.db, ctx.currentUser(req).id, leagueId);
  });

  app.get('/api/leagues/:id/stats/records', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    return leagueRecords(ctx.db, ctx.currentUser(req).id, leagueId);
  });

  app.get('/api/leagues/:id/stats/leaders', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    return leagueLeaders(ctx.db, ctx.currentUser(req).id, leagueId);
  });

  app.get('/api/leagues/:id/stats/managers', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    return managerStats(ctx.db, ctx.currentUser(req).id, leagueId);
  });

  app.get('/api/leagues/:id/standings/share', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    return standingsShareText(ctx.db, ctx.currentUser(req).id, leagueId);
  });

  app.get('/api/leagues/:id/seasons', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    return seasonHistory(ctx.db, ctx.currentUser(req).id, leagueId);
  });

  app.post('/api/leagues/:id/new-season', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    ctx.rateLimit(req, 'new-season', 10, 60_000);
    return startNewSeason(ctx.db, ctx.currentUser(req).id, leagueId);
  });
};
