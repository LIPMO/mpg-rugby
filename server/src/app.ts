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
import { CARD_INFO, CARDS, POSITION_LABELS, POSITIONS, RULES, SLOT_POSITIONS } from './rules/constants.ts';
import { adminResetPassword, deleteLeague, deleteMessage, importPlayers, importStats, listRecentMessages, listUsers, overview, updateGameweek } from './services/admin.ts';
import { APK_FILE, ensureApkDir, latestAppVersion } from './services/appVersion.ts';
import { importPhotosFromCsv } from './services/photos.ts';
import { leagueStats, playerDetail } from './services/stats.ts';
import { closeGameweekAllLeagues, closeGameweekAsOwner, fixtureDetail, simulateStats } from './services/gameweeks.ts';
import { createLeague, joinLeague, leagueDetail, listFixtures, listMyLeagues, startSeason } from './services/leagues.ts';
import { getLineup, saveLineup } from './services/lineups.ts';
import { cancelBid, getRoster, listClubs, listPlayers, mercatoState, placeBid, releasePlayer, resolveRound } from './services/mercato.ts';
import { journal, userLabel } from './services/journal.ts';
import { adminDeleteAccount, assertNotSuspended, changePassword, deleteAccount, login, publicUser, register, type UserRow } from './services/users.ts';
import { ancienneAdresseAppli, page404, registerSite } from './site.ts';
import { sameSecret } from './mcp/oauth.ts';
import { MODULES } from './routes/index.ts';

const publicDir = resolve(new URL('../public', import.meta.url).pathname);

export interface AppOptions {
  db: Db;
  /** Dossier de la version web de l'app (export Expo). Optionnel. */
  webDir?: string;
  logger?: boolean;
}

const ipOf = (req: FastifyRequest) => (req.headers['cf-connecting-ip'] as string | undefined) ?? req.ip ?? null;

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
const teamName = z.string().trim().min(2, "Nom d'équipe trop court").max(40);

export function buildApp(opts: AppOptions) {
  const { db } = opts;
  const app = Fastify({ logger: opts.logger ?? false, trustProxy: true, bodyLimit: 5 * 1024 * 1024 });

  app.register(cors, { origin: true });

  // Protections du navigateur, sur toutes les réponses.
  const enHttps = config.publicUrl.startsWith('https://');
  app.addHook('onSend', async (_req, reply) => {
    if (!reply.hasHeader('x-content-type-options')) reply.header('x-content-type-options', 'nosniff');
    if (!reply.hasHeader('x-frame-options')) reply.header('x-frame-options', 'SAMEORIGIN');
    if (!reply.hasHeader('referrer-policy')) reply.header('referrer-policy', 'strict-origin-when-cross-origin');
    if (enHttps) reply.header('strict-transport-security', 'max-age=31536000');
  });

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
    assertNotSuspended(user);
    return user;
  }

  function requireAdmin(req: FastifyRequest) {
    rateLimit(req, 'admin', 300, 10 * 60 * 1000);
    if (!sameSecret(String(req.headers['x-admin-key'] ?? ''), config.adminKey)) throw new HttpError(401, 'Clé admin invalide');
  }

  // Modules de routes (src/routes/*.ts)
  for (const register of MODULES) register(app, { db, currentUser, requireAdmin, rateLimit });

  // ---------- Infos générales ----------
  app.get('/api/health', async () => ({ ok: true, version: process.env.BREMUS_VERSION ?? 'dev' }));
  app.get('/api/rules', async () => ({
    positions: POSITIONS.map((p) => ({ id: p, label: POSITION_LABELS[p] })),
    slots: SLOT_POSITIONS,
    cards: CARDS.map((c) => ({ id: c, ...CARD_INFO[c] })),
    rules: RULES,
    legal: {
      privacy: `${config.publicUrl}/confidentialite`,
      terms: `${config.publicUrl}/cgu`,
      deleteAccount: `${config.publicUrl}/suppression-compte`,
      legalNotice: `${config.publicUrl}/mentions-legales`,
    },
  }));
  app.get('/api/app-version', async () => ({ latest: await latestAppVersion() }));
  app.get('/api/gameweeks', async () => all(db, 'SELECT * FROM gameweeks ORDER BY number'));

  // ---------- Authentification ----------
  app.post('/api/auth/register', async (req) => {
    rateLimit(req, 'register', 10, 60 * 60 * 1000);
    const body = z
      .object({
        username: z
          .string()
          .trim()
          .min(3, 'Nom d’utilisateur : 3 caractères minimum')
          .max(24, 'Nom d’utilisateur : 24 caractères maximum')
          .regex(/^[\p{L}\p{N}_.-]+$/u, 'Nom d’utilisateur : lettres, chiffres, _ . - uniquement (pas d’espace)'),
        password,
        acceptTerms: z.literal(true, { error: "Tu dois accepter les CGU et la politique de confidentialité" }),
      })
      .parse(req.body);
    const session = register(db, body.username, body.password);
    journal(db, { type: 'compte', actor: { type: 'user', id: session.user.id, name: session.user.username }, action: 'Inscription', target: userLabel(session.user), ip: ipOf(req) });
    return session;
  });

  app.post('/api/auth/login', async (req) => {
    rateLimit(req, 'login', 20, 10 * 60 * 1000);
    const body = z.object({ username: z.string().trim().min(1).max(60), password: z.string().min(1).max(200) }).parse(req.body);
    try {
      const session = login(db, body.username, body.password);
      journal(db, { type: 'connexion', actor: { type: 'user', id: session.user.id, name: session.user.username }, action: 'Connexion', target: userLabel(session.user), ip: ipOf(req) });
      return session;
    } catch (e) {
      journal(db, { type: 'connexion', actor: { type: 'user', name: body.username }, action: 'Connexion refusée', target: body.username, details: (e as Error).message, ip: ipOf(req) });
      throw e;
    }
  });

  // Mot de passe oublié : pas d'e-mail, c'est l'admin qui donne un mot de passe provisoire
  // (page /admin → Comptes). Le joueur le change ensuite ici.
  app.post('/api/me/password', async (req) => {
    rateLimit(req, 'password', 10, 60 * 60 * 1000);
    const body = z.object({ currentPassword: z.string().min(1).max(200), newPassword: password }).parse(req.body);
    const me = currentUser(req);
    const session = changePassword(db, me.id, body.currentPassword, body.newPassword);
    journal(db, { type: 'compte', actor: { type: 'user', id: me.id, name: me.username }, action: 'Mot de passe changé', target: userLabel(me), ip: ipOf(req) });
    return session;
  });

  app.get('/api/me', async (req) => publicUser(currentUser(req)));

  app.post('/api/me/delete', async (req) => {
    rateLimit(req, 'delete', 10, 60 * 60 * 1000);
    const user = currentUser(req);
    const body = z.object({ password: z.string().min(1) }).parse(req.body);
    const result = deleteAccount(db, user.id, body.password);
    journal(db, { type: 'compte', actor: { type: 'user', id: user.id, name: user.username }, action: 'Compte supprimé par son propriétaire', target: userLabel(user), ip: ipOf(req) });
    return result;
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
    const body = z.object({ complete: z.boolean().optional(), bots: z.boolean().optional(), short: z.boolean().optional() }).parse(req.body ?? {});
    return startSeason(db, currentUser(req).id, leagueId, body);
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
  // ---------- Le Comptoir (chat + fil d'actu) : voir src/routes/social.ts ----------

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
    const { csv } = z.object({ csv: z.string() }).parse(req.body);
    const result = importPlayers(db, csv);
    // Colonnes facultatives « photo » (URL http(s)) et « credit_photo » : téléchargées après l'import.
    const photos = await importPhotosFromCsv(db, csv);
    return { ...result, photos, errors: [...result.errors, ...photos.errors] };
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
  app.delete('/api/admin/users/:id', async (req) => {
    requireAdmin(req);
    const { id: userId } = z.object({ id }).parse(req.params);
    return adminDeleteAccount(db, userId);
  });
  app.get('/api/admin/messages', async (req) => {
    requireAdmin(req);
    return listRecentMessages(db);
  });
  app.delete('/api/admin/messages/:id', async (req) => {
    requireAdmin(req);
    const { id: messageId } = z.object({ id }).parse(req.params);
    return deleteMessage(db, messageId);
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

  // ---------- Site de présentation (accueil, règles, pages légales, robots.txt, sitemap.xml) ----------
  registerSite(app);
  app.get('/admin', async (_req, reply) =>
    reply.header('x-robots-tag', 'noindex, nofollow').type('text/html; charset=utf-8').send(readFileSync(join(publicDir, 'admin.html'), 'utf8')),
  );

  // ---------- Applis Android liées au site : les invitations s'ouvrent dans l'appli, la TWA est sans barre d'adresse ----------
  app.get('/.well-known/assetlinks.json', async () =>
    [
      [config.appPackage, config.appFingerprints] as const,
      [config.twaPackage, config.twaFingerprints] as const,
    ]
      .filter(([, keys]) => keys.length)
      .map(([package_name, sha256_cert_fingerprints]) => ({
        relation: ['delegate_permission/common.handle_all_urls'],
        target: { namespace: 'android_app', package_name, sha256_cert_fingerprints },
      })),
  );

  // ---------- APK déposés sur ce serveur (reprise du téléchargement possible) ----------
  app.register(fastifyStatic, {
    root: ensureApkDir(),
    prefix: '/telecharger/',
    decorateReply: false,
    index: false,
    allowedPath: (chemin) => APK_FILE.test(chemin.replace(/^\//, '')),
    setHeaders: (res, chemin) => {
      res.setHeader('content-type', 'application/vnd.android.package-archive');
      res.setHeader('content-disposition', `attachment; filename="${chemin.split(/[\\/]/).pop()}"`);
      res.setHeader('cache-control', 'public, max-age=86400');
      res.setHeader('x-robots-tag', 'noindex');
    },
  });

  // ---------- Version web de l'application (export Expo), servie sous /jouer/ ----------
  // Seuls les fichiers du jeu s'exécutent : ni script injecté dans un message, ni outil de mesure ajouté par un intermédiaire.
  const cspAppli =
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";
  const webDir = opts.webDir && existsSync(join(opts.webDir, 'index.html')) ? resolve(opts.webDir) : null;
  if (webDir) {
    app.register(fastifyStatic, {
      root: webDir,
      prefix: '/jouer/',
      setHeaders: (res, chemin) => {
        res.setHeader('x-robots-tag', 'noindex');
        if (chemin.endsWith('.html')) res.setHeader('content-security-policy', cspAppli);
        // Fichiers dont le nom change à chaque version : cache long. Le reste : toujours revérifié.
        if (/[\\/]_expo[\\/]|[\\/]assets[\\/]/.test(chemin)) res.setHeader('cache-control', 'public, max-age=31536000, immutable');
        else res.setHeader('cache-control', 'no-cache');
      },
    });
    app.get('/jouer/jouer', async (_req, reply) => reply.redirect('/jouer/parties', 302));
    app.get('/jouer', async (req, reply) => reply.redirect(`/jouer/${req.url.slice('/jouer'.length)}`, 301));
  } else {
    app.get('/jouer/', async (_req, reply) =>
      reply.type('text/html; charset=utf-8').send('<h1>Mon Brémus</h1><p>Version web du jeu non construite. Voir le README.</p>'),
    );
  }
  app.setNotFoundHandler((req, reply) => {
    const chemin = req.url.split('?')[0];
    if (chemin.startsWith('/api/') || req.method !== 'GET') return reply.status(404).send({ error: 'Introuvable' });
    const estFichier = /\.[a-z0-9]+$/i.test(chemin);
    // Les routes de l'appli (ex. /jouer/league/3) renvoient index.html ; un fichier manquant (.js, .png…) reste un 404.
    if (webDir && chemin.startsWith('/jouer/') && !estFichier) {
      return reply.header('x-robots-tag', 'noindex').header('content-security-policy', cspAppli).header('cache-control', 'no-cache').type('text/html; charset=utf-8').send(readFileSync(join(webDir, 'index.html')));
    }
    const nouvelle = !estFichier ? ancienneAdresseAppli(chemin) : null;
    if (nouvelle) return reply.redirect(nouvelle + req.url.slice(chemin.length), 301);
    return page404(reply);
  });

  return app;
}
