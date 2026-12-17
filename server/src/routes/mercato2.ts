// Routes v0.4 « Mercato & échanges » : liste avancée des joueurs (filtres, tris, forme), liste de souhaits,
// comparateur, budget détaillé, historique des transferts et échanges entre managers.
import { z } from 'zod';
import { POSITIONS } from '../rules/constants.ts';
import { requireMembership } from '../services/leagues.ts';
import { budgetDetails, comparePlayers, listWishlist, searchPlayers, setFavorite } from '../services/scouting.ts';
import { listTrades, MAX_PLAYERS_PER_SIDE, proposeTrade, respondTrade } from '../services/trades.ts';
import { listTransfers } from '../services/transfers.ts';
import type { RouteModule } from './context.ts';

const id = z.coerce.number().int().positive();
const leagueParams = z.object({ id });
const money = z.coerce.number().int().min(0).max(100000);

export const register: RouteModule = (app, ctx) => {
  app.get('/api/leagues/:id/mercato/players', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    const q = z
      .object({
        position: z.enum(POSITIONS).optional(),
        club: z.string().max(60).optional(),
        search: z.string().trim().max(60).optional(),
        minPrice: money.optional(),
        maxPrice: money.optional(),
        available: z.enum(['true', 'false']).optional(),
        favorites: z.enum(['true', 'false']).optional(),
        sort: z.enum(['price', 'rating', 'form', 'name']).optional(),
        order: z.enum(['asc', 'desc']).optional(),
        limit: z.coerce.number().int().min(1).max(200).optional(),
        offset: z.coerce.number().int().min(0).max(100000).optional(),
      })
      .parse(req.query);
    return searchPlayers(ctx.db, ctx.currentUser(req).id, leagueId, {
      ...q,
      search: q.search || undefined,
      available: q.available === 'true',
      favorites: q.favorites === 'true',
    });
  });

  app.get('/api/leagues/:id/mercato/budget', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    return budgetDetails(ctx.db, ctx.currentUser(req).id, leagueId);
  });

  // ---------- Liste de souhaits ----------
  app.get('/api/leagues/:id/wishlist', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    return listWishlist(ctx.db, ctx.currentUser(req).id, leagueId);
  });

  app.put('/api/leagues/:id/wishlist/:playerId', async (req) => {
    const p = z.object({ id, playerId: id }).parse(req.params);
    return setFavorite(ctx.db, ctx.currentUser(req).id, p.id, p.playerId, true);
  });

  app.delete('/api/leagues/:id/wishlist/:playerId', async (req) => {
    const p = z.object({ id, playerId: id }).parse(req.params);
    return setFavorite(ctx.db, ctx.currentUser(req).id, p.id, p.playerId, false);
  });

  // ---------- Comparateur ----------
  app.get('/api/leagues/:id/compare', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    const q = z.object({ a: id, b: id }).parse(req.query);
    return comparePlayers(ctx.db, ctx.currentUser(req).id, leagueId, q.a, q.b);
  });

  // ---------- Historique des transferts ----------
  app.get('/api/leagues/:id/transfers', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    const q = z
      .object({
        kind: z.enum(['auction', 'release', 'trade']).optional(),
        memberId: id.optional(),
        limit: z.coerce.number().int().min(1).max(300).optional(),
        beforeId: id.optional(),
      })
      .parse(req.query);
    requireMembership(ctx.db, ctx.currentUser(req).id, leagueId);
    return listTransfers(ctx.db, leagueId, q);
  });

  // ---------- Échanges ----------
  app.get('/api/leagues/:id/trades', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    return listTrades(ctx.db, ctx.currentUser(req).id, leagueId);
  });

  app.post('/api/leagues/:id/trades', async (req) => {
    const { id: leagueId } = leagueParams.parse(req.params);
    const players = z.array(z.number().int().positive()).max(MAX_PLAYERS_PER_SIDE);
    const body = z
      .object({
        toMemberId: z.number().int().positive(),
        offeredPlayerIds: players.default([]),
        requestedPlayerIds: players.default([]),
        cash: z.number().int().min(-100000).max(100000).default(0),
        message: z.string().trim().max(280).optional(),
      })
      .parse(req.body);
    return proposeTrade(ctx.db, ctx.currentUser(req).id, leagueId, body);
  });

  app.post('/api/leagues/:id/trades/:tradeId/:action', async (req) => {
    const p = z.object({ id, tradeId: id, action: z.enum(['accept', 'refuse', 'cancel']) }).parse(req.params);
    return respondTrade(ctx.db, ctx.currentUser(req).id, p.id, p.tradeId, p.action);
  });
};
