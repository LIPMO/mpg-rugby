// Console d'administration v0.4 (page /admin) : nouvelles routes /api/admin/*, annonce publique,
// mode maintenance, journal d'audit, compteur de requêtes et en-têtes de sécurité de la page /admin.
// Les routes admin historiques (import, reset mot de passe, modération…) restent dans app.ts.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { verifyToken } from '../auth.ts';
import { type Db, run } from '../db.ts';
import { POSITIONS } from '../rules/constants.ts';
import {
  audit,
  createBackup,
  createPlayer,
  dashboard,
  deleteStats,
  excludeMember,
  getMaintenance,
  health,
  leagueAdminDetail,
  listAudit,
  listBackups,
  listGameweeksAdmin,
  previewImport,
  publicAnnouncement,
  renameLeague,
  resolveBackup,
  saveManualStats,
  searchPlayers,
  searchUsers,
  setAnnouncement,
  setMaintenance,
  setSuspended,
  statsForGameweek,
  transferOwnership,
  updatePlayer,
  activeAnnouncement,
} from '../services/adminConsole.ts';
import { autoPhotoInBackground } from '../services/adminPlus.ts';
import type { RouteModule } from './context.ts';

const publicDir = resolve(new URL('../../public', import.meta.url).pathname);

const id = z.coerce.number().int().positive();
const page = z.coerce.number().int().min(1).max(100_000).default(1);
const name = z.string().trim().min(1, 'Champ obligatoire').max(60);

/** En-têtes de la page /admin et de ses fichiers : tout vient du serveur lui-même, aucun script inline. */
export const ADMIN_PAGE_HEADERS = {
  'content-security-policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'",
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cache-control': 'no-store',
  'x-robots-tag': 'noindex, nofollow',
};

/** Routes toujours accessibles pendant la maintenance. */
function bypassMaintenance(path: string) {
  return !path.startsWith('/api/') || path === '/api/health' || path === '/api/announcement' || path.startsWith('/api/admin/');
}

/** Actions admin enregistrées au journal d'audit : « MÉTHODE route » → libellé. */
const AUDITED: Record<string, string> = {
  'POST /api/admin/players/import': 'Import CSV des joueurs',
  'POST /api/admin/stats/import': 'Import CSV des stats',
  'POST /api/admin/stats/simulate': 'Simulation de stats',
  'POST /api/admin/gameweeks/close': 'Calcul d’une journée',
  'PUT /api/admin/gameweeks/:number': 'Journée créée / modifiée',
  'POST /api/admin/users/:id/reset-password': 'Mot de passe provisoire',
  'DELETE /api/admin/users/:id': 'Suppression de compte',
  'POST /api/admin/users/:id/suspend': 'Suspension / réactivation de compte',
  'DELETE /api/admin/messages/:id': 'Message du Comptoir retiré',
  'DELETE /api/admin/leagues/:id': 'Suppression de ligue',
  'PATCH /api/admin/leagues/:id': 'Ligue renommée',
  'POST /api/admin/leagues/:id/owner': 'Présidence transférée',
  'DELETE /api/admin/leagues/:id/members/:memberId': 'Manager exclu',
  'POST /api/admin/players': 'Joueur ajouté',
  'PATCH /api/admin/players/:id': 'Joueur modifié',
  'PUT /api/admin/players/:id/photo': 'Photo de joueur ajoutée',
  'PATCH /api/admin/players/:id/photo': 'Crédit photo modifié',
  'DELETE /api/admin/players/:id/photo': 'Photo de joueur retirée',
  'PUT /api/admin/stats': 'Stats saisies à la main',
  'DELETE /api/admin/stats/:playerId/:gameweek': 'Stats effacées',
  'POST /api/admin/backups': 'Sauvegarde créée',
  'GET /api/admin/backups/:name': 'Sauvegarde téléchargée',
  'PUT /api/admin/announcement': 'Annonce publiée',
  'DELETE /api/admin/announcement': 'Annonce retirée',
  'PUT /api/admin/maintenance': 'Mode maintenance',
};

function sanitizeBody(body: unknown) {
  if (!body || typeof body !== 'object') return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (/password/i.test(k)) continue;
    if (k === 'image' && typeof v === 'string') out.image = `${Math.round((v.length * 3) / 4 / 1024)} Ko`;
    else if (k === 'csv' && typeof v === 'string') out.csv = `${v.split(/\r?\n/).filter((l) => l.trim()).length - 1} ligne(s)`;
    else out[k] = typeof v === 'string' && v.length > 200 ? `${v.slice(0, 200)}…` : v;
  }
  return Object.keys(out).length ? out : undefined;
}

function auditTarget(params: Record<string, string>, payload: unknown) {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params ?? {})) parts.push(`${k}=${v}`);
  if (typeof payload === 'string' && payload.startsWith('{')) {
    try {
      const j = JSON.parse(payload) as Record<string, unknown>;
      for (const k of ['username', 'name', 'team_name', 'player']) if (typeof j[k] === 'string') parts.push(j[k] as string);
    } catch {
      // réponse non JSON : on garde les paramètres
    }
  }
  return parts.join(' · ') || null;
}

function clientIp(req: FastifyRequest) {
  return (req.headers['cf-connecting-ip'] as string | undefined) ?? req.ip ?? null;
}

function serveAsset(reply: FastifyReply, file: string, type: string) {
  return reply.headers(ADMIN_PAGE_HEADERS).type(type).send(readFileSync(join(publicDir, file), 'utf8'));
}

/** Mémorise la dernière activité d'un compte (au plus une écriture toutes les 30 s par compte). */
function touchLastSeen(db: Db, seen: Map<number, number>, req: FastifyRequest) {
  const header = req.headers.authorization ?? '';
  if (!header.startsWith('Bearer ')) return;
  const payload = verifyToken(header.slice(7));
  if (!payload) return;
  const now = Date.now();
  if ((seen.get(payload.sub) ?? 0) > now - 30_000) return;
  seen.set(payload.sub, now);
  try {
    run(db, 'UPDATE users SET last_seen_at = ? WHERE id = ?', [new Date(now).toISOString(), payload.sub]);
  } catch {
    // jamais bloquant
  }
}

export const register: RouteModule = (app, ctx) => {
  const { db, requireAdmin } = ctx;
  const counters = { requests: 0, errors: 0, startedAt: Date.now() };
  const seen = new Map<number, number>();

  // ---------- Hooks globaux : compteur, maintenance, sécurité de /admin, audit ----------
  app.addHook('onRequest', async (req, reply) => {
    counters.requests++;
    const path = req.url.split('?')[0];
    if (bypassMaintenance(path) || req.method === 'OPTIONS') return;
    const m = getMaintenance(db);
    if (m.active) return reply.status(503).header('retry-after', '300').send({ error: m.message, maintenance: true });
  });

  app.addHook('onSend', async (req, reply, payload) => {
    const path = req.url.split('?')[0];
    if (path === '/admin' || path === '/admin/') reply.headers(ADMIN_PAGE_HEADERS);
    const label = AUDITED[`${req.method} ${req.routeOptions.url}`];
    if (label && reply.statusCode < 400) {
      let details = sanitizeBody(req.body);
      if (label === 'Mode maintenance' && details) details = { ...details, active: (details as { active?: boolean }).active ? 'activé' : 'désactivé' };
      audit(db, label, auditTarget(req.params as Record<string, string>, payload), details, clientIp(req));
    }
    return payload;
  });

  app.addHook('onResponse', async (req, reply) => {
    if (reply.statusCode >= 500) counters.errors++;
    if (reply.statusCode < 400 && req.url.startsWith('/api/') && !req.url.startsWith('/api/admin/')) touchLastSeen(db, seen, req);
  });

  // ---------- Fichiers de la page /admin (CSS et JS séparés : CSP sans 'unsafe-inline') ----------
  app.get('/admin/admin.js', async (_req, reply) => serveAsset(reply, 'admin.js', 'text/javascript; charset=utf-8'));
  app.get('/admin/admin.css', async (_req, reply) => serveAsset(reply, 'admin.css', 'text/css; charset=utf-8'));

  // ---------- Public : annonce + maintenance (lue par l'appli) ----------
  app.get('/api/announcement', async (_req, reply) => {
    reply.header('cache-control', 'no-cache');
    return publicAnnouncement(db);
  });

  // ---------- Tableau de bord et santé ----------
  app.get('/api/admin/dashboard', async (req) => {
    requireAdmin(req);
    return dashboard(db);
  });
  app.get('/api/admin/health', async (req) => {
    requireAdmin(req);
    return health(db, counters);
  });

  // ---------- Comptes ----------
  app.get('/api/admin/accounts', async (req) => {
    requireAdmin(req);
    const q = z
      .object({
        q: z.string().trim().max(60).optional(),
        filter: z.enum(['all', 'active', 'suspended', 'provisional', 'inactive', 'online', 'muted', 'staff']).default('all'),
        sort: z.enum(['username', 'created_at', 'last_seen_at', 'leagues', 'messages']).default('created_at'),
        dir: z.enum(['asc', 'desc']).default('desc'),
        page,
        pageSize: z.coerce.number().int().min(5).max(200).default(25),
      })
      .parse(req.query);
    return searchUsers(db, q);
  });
  app.post('/api/admin/users/:id/suspend', async (req) => {
    requireAdmin(req);
    const { id: userId } = z.object({ id }).parse(req.params);
    const body = z.object({ suspended: z.boolean(), reason: z.string().trim().max(200).optional().nullable() }).parse(req.body);
    return setSuspended(db, userId, body.suspended, body.reason);
  });

  // ---------- Ligues ----------
  app.get('/api/admin/leagues/:id', async (req) => {
    requireAdmin(req);
    return leagueAdminDetail(db, z.object({ id }).parse(req.params).id);
  });
  app.patch('/api/admin/leagues/:id', async (req) => {
    requireAdmin(req);
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const body = z.object({ name: z.string().trim().min(3, 'Nom de ligue trop court').max(40) }).parse(req.body);
    return renameLeague(db, leagueId, body.name);
  });
  app.post('/api/admin/leagues/:id/owner', async (req) => {
    requireAdmin(req);
    const { id: leagueId } = z.object({ id }).parse(req.params);
    return transferOwnership(db, leagueId, z.object({ memberId: id }).parse(req.body).memberId);
  });
  app.delete('/api/admin/leagues/:id/members/:memberId', async (req) => {
    requireAdmin(req);
    const p = z.object({ id, memberId: id }).parse(req.params);
    return excludeMember(db, p.id, p.memberId);
  });

  // ---------- Joueurs réels ----------
  const playerFields = {
    first_name: name,
    last_name: name,
    club: name,
    position: z.enum(POSITIONS, { error: 'Poste invalide' }),
    price: z.coerce.number().int().min(1, 'Prix : 1 minimum').max(500),
    unavailable: z.boolean().optional(),
    active: z.boolean().optional(),
  };
  app.get('/api/admin/players', async (req) => {
    requireAdmin(req);
    const q = z
      .object({
        q: z.string().trim().max(60).optional(),
        club: z.string().max(60).optional(),
        position: z.enum(POSITIONS).optional(),
        status: z.enum(['all', 'available', 'unavailable', 'inactive', 'nophoto']).default('all'),
        page,
        pageSize: z.coerce.number().int().min(5).max(200).default(30),
      })
      .parse(req.query);
    return searchPlayers(db, { ...q, club: q.club || undefined });
  });
  app.post('/api/admin/players', async (req) => {
    requireAdmin(req);
    const player = createPlayer(db, z.object(playerFields).parse(req.body));
    return { ...player, autoPhoto: autoPhotoInBackground(db, player.id) };
  });
  app.patch('/api/admin/players/:id', async (req) => {
    requireAdmin(req);
    const { id: playerId } = z.object({ id }).parse(req.params);
    return updatePlayer(db, playerId, z.object(playerFields).partial().parse(req.body));
  });

  // ---------- Import CSV : aperçu avant validation ----------
  app.post('/api/admin/import/preview', async (req) => {
    requireAdmin(req);
    const body = z.object({ kind: z.enum(['players', 'stats']), csv: z.string().max(4_000_000) }).parse(req.body);
    return previewImport(db, body.kind, body.csv);
  });

  // ---------- Journées ----------
  app.get('/api/admin/gameweeks', async (req) => {
    requireAdmin(req);
    return listGameweeksAdmin(db);
  });

  // ---------- Stats manuelles ----------
  app.get('/api/admin/stats', async (req) => {
    requireAdmin(req);
    const q = z.object({ gameweek: id, q: z.string().trim().max(60).optional(), club: z.string().max(60).optional() }).parse(req.query);
    return statsForGameweek(db, q.gameweek, q.q || undefined, q.club || undefined);
  });
  app.put('/api/admin/stats', async (req) => {
    requireAdmin(req);
    const int = z.coerce.number().int().min(0).max(99).default(0);
    const body = z
      .object({
        playerId: id,
        gameweek: id,
        played: z.boolean().default(true),
        minutes: z.coerce.number().int().min(0).max(120).default(80),
        rating: z.coerce.number().min(0, 'Note entre 0 et 10').max(10, 'Note entre 0 et 10').default(0),
        tries: int,
        conversions: int,
        penalties: int,
        drop_goals: int,
      })
      .parse(req.body);
    return saveManualStats(db, body);
  });
  app.delete('/api/admin/stats/:playerId/:gameweek', async (req) => {
    requireAdmin(req);
    const p = z.object({ playerId: id, gameweek: id }).parse(req.params);
    return deleteStats(db, p.playerId, p.gameweek);
  });

  // ---------- Sauvegardes ----------
  app.get('/api/admin/backups', async (req) => {
    requireAdmin(req);
    return listBackups();
  });
  app.post('/api/admin/backups', async (req) => {
    requireAdmin(req);
    return createBackup(db);
  });
  app.get('/api/admin/backups/:name', async (req, reply) => {
    requireAdmin(req);
    const { name: file } = z.object({ name: z.string().max(200) }).parse(req.params);
    const b = resolveBackup(file);
    return reply
      .header('content-disposition', `attachment; filename="${file}"`)
      .header('content-length', String(b.size))
      .header('cache-control', 'no-store')
      .type('application/octet-stream')
      .send(b.stream());
  });

  // ---------- Annonce globale et maintenance ----------
  app.get('/api/admin/announcement', async (req) => {
    requireAdmin(req);
    return { announcement: activeAnnouncement(db), maintenance: getMaintenance(db) };
  });
  app.put('/api/admin/announcement', async (req) => {
    requireAdmin(req);
    const body = z
      .object({
        message: z.string().trim().min(3, 'Message trop court').max(500, 'Message trop long (500 caractères max)'),
        level: z.enum(['info', 'alerte']).default('info'),
        endsAt: z.string().max(40).optional().nullable(),
      })
      .parse(req.body);
    return setAnnouncement(db, body);
  });
  app.delete('/api/admin/announcement', async (req) => {
    requireAdmin(req);
    setAnnouncement(db, null);
    return { deleted: true };
  });
  app.put('/api/admin/maintenance', async (req) => {
    requireAdmin(req);
    const body = z.object({ active: z.boolean(), message: z.string().trim().max(300).optional() }).parse(req.body);
    return setMaintenance(db, body.active, body.message);
  });

  // ---------- Journal d'audit ----------
  app.get('/api/admin/audit', async (req) => {
    requireAdmin(req);
    const q = z.object({ q: z.string().trim().max(60).optional(), page, pageSize: z.coerce.number().int().min(5).max(200).default(50) }).parse(req.query);
    return listAudit(db, { ...q, q: q.q || undefined });
  });
};
