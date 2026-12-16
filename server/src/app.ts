import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { z } from 'zod';
import { verifyToken } from './auth.ts';
import { config } from './config.ts';
import { all, type Db, get } from './db.ts';
import { HttpError } from './errors.ts';
import { sendMail } from './mail.ts';
import { CARD_INFO, CARDS, POSITION_LABELS, POSITIONS, RULES, SLOT_POSITIONS } from './rules/constants.ts';
import { adminResetPassword, deleteLeague, importPlayers, importStats, listUsers, overview, updateGameweek } from './services/admin.ts';
import { latestAppVersion } from './services/appVersion.ts';
import { listMessages, postMessage } from './services/social.ts';
import { leagueStats, playerDetail } from './services/stats.ts';
import { closeGameweekAllLeagues, closeGameweekAsOwner, fixtureDetail, simulateStats } from './services/gameweeks.ts';
import { createLeague, joinLeague, leagueDetail, listFixtures, listMyLeagues, startSeason } from './services/leagues.ts';
import { getLineup, saveLineup } from './services/lineups.ts';
import { cancelBid, getRoster, listClubs, listPlayers, mercatoState, placeBid, releasePlayer, resolveRound } from './services/mercato.ts';
import { createPasswordReset, deleteAccount, login, publicUser, register, resetPassword, type UserRow } from './services/users.ts';

const publicDir = resolve(new URL('../public', import.meta.url).pathname);

export interface AppOptions {
  db: Db;
  /** Dossier de la version web de l'app (export Expo). Optionnel. */
  webDir?: string;
  logger?: boolean;
}

// --- Limitation simple des tentatives sur les routes sensibles (anti-bruteforce) ---
const hits = new Map<string, { count: number; reset: number }>();
function rateLimit(req: FastifyRequest, key: string, max: number, windowMs: number) {
  const ip = (req.headers['cf-connecting-ip'] as string | undefined) ?? req.ip;
  const k = `${key}:${ip}`;
  const now = Date.now();
  const h = hits.get(k);
  if (!h || h.reset < now) {
    hits.set(k, { count: 1, reset: now + windowMs });
    return;
  }
  if (++h.count > max) throw new HttpError(429, 'Trop de tentatives, réessaie dans quelques minutes');
}

const id = z.coerce.number().int().positive();
const password = z.string().min(8, 'Mot de passe : 8 caractères minimum').max(200);
const email = z.string().trim().toLowerCase().email('E-mail invalide').max(200);
const teamName = z.string().trim().min(2, "Nom d'équipe trop court").max(40);

export function buildApp(opts: AppOptions) {
  const { db } = opts;
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: true, bodyLimit: 5 * 1024 * 1024 });

  app.register(cors, { origin: true });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) return reply.status(err.statusCode).send({ error: err.message });
    if (err instanceof z.ZodError) return reply.status(400).send({ error: err.issues[0]?.message ?? 'Requête invalide' });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status < 500) return reply.status(status).send({ error: (err as Error).message });
    app.log.error(err);
    return reply.status(500).send({ error: 'Erreur serveur' });
  });

  function currentUser(req: FastifyRequest): UserRow {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const payload = token ? verifyToken(token) : null;
    const user = payload ? get<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [payload.sub]) : undefined;
    if (!payload || !user || user.token_version !== payload.ver) throw new HttpError(401, 'Session expirée, reconnecte-toi');
    return user;
  }

  function requireAdmin(req: FastifyRequest) {
    rateLimit(req, 'admin', 300, 10 * 60 * 1000);
    if (req.headers['x-admin-key'] !== config.adminKey) throw new HttpError(401, 'Clé admin invalide');
  }

  // ---------- Infos générales ----------
  app.get('/api/health', async () => ({ ok: true, version: process.env.BREMUS_VERSION ?? 'dev' }));
  app.get('/api/rules', async () => ({
    positions: POSITIONS.map((p) => ({ id: p, label: POSITION_LABELS[p] })),
    slots: SLOT_POSITIONS,
    cards: CARDS.map((c) => ({ id: c, ...CARD_INFO[c] })),
    rules: RULES,
    legal: {
      privacy: `${config.publicUrl}/legal/privacy.html`,
      terms: `${config.publicUrl}/legal/terms.html`,
      deleteAccount: `${config.publicUrl}/legal/delete-account.html`,
    },
  }));
  app.get('/api/app-version', async () => ({ latest: await latestAppVersion() }));
  app.get('/api/gameweeks', async () => all(db, 'SELECT * FROM gameweeks ORDER BY number'));

  // ---------- Authentification ----------
  app.post('/api/auth/register', async (req) => {
    rateLimit(req, 'register', 10, 60 * 60 * 1000);
    const body = z
      .object({
        email,
        username: z.string().trim().min(3, 'Pseudo : 3 caractères minimum').max(24).regex(/^[\p{L}\p{N}_.-]+$/u, 'Pseudo : lettres, chiffres, _ . - uniquement'),
        password,
        acceptTerms: z.literal(true, { error: "Tu dois accepter les CGU et la politique de confidentialité" }),
      })
      .parse(req.body);
    return register(db, body.email, body.username, body.password);
  });

  app.post('/api/auth/login', async (req) => {
    rateLimit(req, 'login', 20, 10 * 60 * 1000);
    const body = z.object({ email, password: z.string().min(1).max(200) }).parse(req.body);
    return login(db, body.email, body.password);
  });

  app.post('/api/auth/forgot', async (req) => {
    rateLimit(req, 'forgot', 5, 60 * 60 * 1000);
    const body = z.object({ email }).parse(req.body);
    const reset = createPasswordReset(db, body.email);
    if (reset) {
      await sendMail(
        reset.user.email,
        'Mon Brémus — code de réinitialisation',
        `Salut ${reset.user.username},\n\nTon code pour choisir un nouveau mot de passe : ${reset.code}\nIl est valable 15 minutes.\n\nSi tu n'as rien demandé, ignore ce message.\n\n— Mon Brémus`,
        (m) => app.log.warn(m),
      );
    }
    // Même réponse dans tous les cas (on ne révèle pas si l'e-mail existe).
    return { ok: true };
  });

  app.post('/api/auth/reset', async (req) => {
    rateLimit(req, 'reset', 20, 60 * 60 * 1000);
    const body = z.object({ email, code: z.string().trim().regex(/^\d{6}$/, 'Code à 6 chiffres'), password }).parse(req.body);
    return resetPassword(db, body.email, body.code, body.password);
  });

  app.get('/api/me', async (req) => publicUser(currentUser(req)));

  app.post('/api/me/delete', async (req) => {
    rateLimit(req, 'delete', 10, 60 * 60 * 1000);
    const user = currentUser(req);
    const body = z.object({ password: z.string().min(1) }).parse(req.body);
    return deleteAccount(db, user.id, body.password);
  });

  // ---------- Ligues ----------
  app.get('/api/leagues', async (req) => listMyLeagues(db, currentUser(req).id));

  app.post('/api/leagues', async (req) => {
    const user = currentUser(req);
    const body = z.object({ name: z.string().trim().min(3, 'Nom de ligue trop court').max(40), teamName }).parse(req.body);
    return createLeague(db, user.id, body.name, body.teamName);
  });

  app.post('/api/leagues/join', async (req) => {
    const user = currentUser(req);
    rateLimit(req, 'join', 30, 10 * 60 * 1000);
    const body = z.object({ code: z.string().trim().min(4).max(12), teamName }).parse(req.body);
    return joinLeague(db, user.id, body.code, body.teamName);
  });

  app.get('/api/leagues/:id', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    return leagueDetail(db, currentUser(req).id, leagueId);
  });

  app.post('/api/leagues/:id/start', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    return startSeason(db, currentUser(req).id, leagueId);
  });

  app.get('/api/leagues/:id/fixtures', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    return listFixtures(db, currentUser(req).id, leagueId);
  });

  app.get('/api/leagues/:id/fixtures/:fixtureId', async (req) => {
    const p = z.object({ id, fixtureId: id }).parse(req.params);
    return fixtureDetail(db, currentUser(req).id, p.id, p.fixtureId);
  });

  app.post('/api/leagues/:id/close-gameweek', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const body = z.object({ gameweek: id }).parse(req.body);
    return closeGameweekAsOwner(db, currentUser(req).id, leagueId, body.gameweek);
  });

  // ---------- Mercato ----------
  // ---------- Le Comptoir (chat + fil d'actu) ----------
  app.get('/api/leagues/:id/messages', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const { after } = z.object({ after: z.coerce.number().int().min(0).optional() }).parse(req.query);
    return listMessages(db, currentUser(req).id, leagueId, after);
  });
  app.post('/api/leagues/:id/messages', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const { body } = z.object({ body: z.string().max(2000) }).parse(req.body);
    return postMessage(db, currentUser(req).id, leagueId, body);
  });

  // ---------- Fiches joueurs et statistiques ----------
  app.get('/api/leagues/:id/players/:playerId', async (req) => {
    const p = z.object({ id, playerId: id }).parse(req.params);
    return playerDetail(db, currentUser(req).id, p.id, p.playerId);
  });
  app.get('/api/leagues/:id/stats', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    return leagueStats(db, currentUser(req).id, leagueId);
  });

  app.get('/api/clubs', async () => listClubs(db));

  app.get('/api/leagues/:id/players', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const q = z
      .object({
        position: z.enum(POSITIONS).optional(),
        club: z.string().max(60).optional(),
        search: z.string().max(60).optional(),
        available: z.enum(['true', 'false']).optional(),
      })
      .parse(req.query);
    return listPlayers(db, currentUser(req).id, leagueId, { ...q, available: q.available === 'true' });
  });

  app.get('/api/leagues/:id/mercato', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    return mercatoState(db, currentUser(req).id, leagueId);
  });

  app.post('/api/leagues/:id/bids', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const body = z.object({ playerId: id, amount: z.number().int().positive() }).parse(req.body);
    return placeBid(db, currentUser(req).id, leagueId, body.playerId, body.amount);
  });

  app.delete('/api/leagues/:id/bids/:bidId', async (req) => {
    const p = z.object({ id, bidId: id }).parse(req.params);
    return cancelBid(db, currentUser(req).id, p.id, p.bidId);
  });

  app.post('/api/leagues/:id/mercato/resolve', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    return resolveRound(db, currentUser(req).id, leagueId);
  });

  app.get('/api/leagues/:id/roster', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const q = z.object({ memberId: id.optional() }).parse(req.query);
    return getRoster(db, currentUser(req).id, leagueId, q.memberId);
  });

  app.post('/api/leagues/:id/release', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const body = z.object({ playerId: id }).parse(req.body);
    return releasePlayer(db, currentUser(req).id, leagueId, body.playerId);
  });

  // ---------- Compositions ----------
  app.get('/api/leagues/:id/lineup', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const q = z.object({ gameweek: id.optional() }).parse(req.query);
    return getLineup(db, currentUser(req).id, leagueId, q.gameweek);
  });

  app.put('/api/leagues/:id/lineup', async (req) => {
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const body = z
      .object({
        gameweek: id,
        slots: z.record(z.string(), z.number().int().positive().nullable()),
        card: z.enum(CARDS).nullable(),
      })
      .parse(req.body);
    return saveLineup(db, currentUser(req).id, leagueId, body.gameweek, body.slots, body.card);
  });

  // ---------- Administration (clé ADMIN_KEY dans l'en-tête x-admin-key) ----------
  app.get('/api/admin/overview', async (req) => {
    requireAdmin(req);
    return overview(db);
  });
  app.post('/api/admin/players/import', async (req) => {
    requireAdmin(req);
    return importPlayers(db, z.object({ csv: z.string() }).parse(req.body).csv);
  });
  app.post('/api/admin/stats/import', async (req) => {
    requireAdmin(req);
    return importStats(db, z.object({ csv: z.string() }).parse(req.body).csv);
  });
  app.post('/api/admin/stats/simulate', async (req) => {
    requireAdmin(req);
    return simulateStats(db, z.object({ gameweek: id }).parse(req.body).gameweek);
  });
  app.post('/api/admin/gameweeks/close', async (req) => {
    requireAdmin(req);
    return closeGameweekAllLeagues(db, z.object({ gameweek: id }).parse(req.body).gameweek);
  });
  app.get('/api/admin/users', async (req) => {
    requireAdmin(req);
    return listUsers(db);
  });
  app.post('/api/admin/users/:id/reset-password', async (req) => {
    requireAdmin(req);
    return adminResetPassword(db, z.object({ id }).parse(req.params).id);
  });
  app.delete('/api/admin/leagues/:id', async (req) => {
    requireAdmin(req);
    return deleteLeague(db, z.object({ id }).parse(req.params).id);
  });
  app.put('/api/admin/gameweeks/:number', async (req) => {
    requireAdmin(req);
    const { number } = z.object({ number: id }).parse(req.params);
    const body = z.object({ firstKickoff: z.string(), label: z.string().max(60).optional() }).parse(req.body);
    return updateGameweek(db, number, body.firstKickoff, body.label);
  });

  // ---------- Pages légales (l'e-mail de contact est injecté depuis la config) ----------
  app.get('/legal/:page', async (req: FastifyRequest, reply: FastifyReply) => {
    const { page } = z.object({ page: z.enum(['privacy.html', 'terms.html', 'delete-account.html']) }).parse(req.params);
    const html = readFileSync(join(publicDir, 'legal', page), 'utf8')
      .replaceAll('{{CONTACT_EMAIL}}', config.contactEmail)
      .replaceAll('{{PUBLIC_URL}}', config.publicUrl);
    return reply.type('text/html; charset=utf-8').send(html);
  });
  app.get('/admin', async (_req, reply) => reply.type('text/html; charset=utf-8').send(readFileSync(join(publicDir, 'admin.html'), 'utf8')));

  // ---------- Version web de l'application (export Expo) ----------
  const webDir = opts.webDir && existsSync(join(opts.webDir, 'index.html')) ? resolve(opts.webDir) : null;
  if (webDir) {
    app.register(fastifyStatic, { root: webDir, prefix: '/' });
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?')[0];
      // Les routes de l'app (ex. /league/3) renvoient index.html ; un fichier manquant (.js, .png…) reste un 404.
      if (req.method === 'GET' && !path.startsWith('/api/') && !/\.[a-z0-9]+$/i.test(path)) {
        return reply.type('text/html; charset=utf-8').send(readFileSync(join(webDir, 'index.html')));
      }
      return reply.status(404).send({ error: 'Introuvable' });
    });
  } else {
    app.get('/', async (_req, reply) =>
      reply.type('text/html; charset=utf-8').send('<h1>Mon Brémus — API</h1><p>Version web non construite. Voir le README.</p>'),
    );
  }

  return app;
}
