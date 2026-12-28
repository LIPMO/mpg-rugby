// Console d'administration 1.0 : comptes (rôles, sourdine, sessions), joueurs (photos auto, reset),
// chat et modération, journal, statistiques, base de données, redémarrage du serveur.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db.ts';
import { audit, createBackup, resolveBackup } from '../services/adminConsole.ts';
import {
  adminChatMessages,
  dbRows,
  dbTables,
  deletePlayer,
  logoutEverywhere,
  removeAllPlayers,
  resetPlayers,
  serverStats,
  setRoleAndPermissions,
  userFull,
} from '../services/adminPlus.ts';
import { photoFillStatus, startPhotoFill, stopPhotoFill } from '../services/photoFill.ts';
import { chatSettings, deleteChatMessage, saveChatSettings } from '../services/community.ts';
import { JOURNAL_TYPES, listJournal } from '../services/journal.ts';
import { listReports, muteUser, resolveReport, unmuteUser } from '../services/moderation.ts';
import { PERMISSIONS, ROLES } from '../services/roles.ts';
import { syncAll } from '../top14/sync.ts';
import type { RouteModule } from './context.ts';
import { plural } from '../text.ts';

const id = z.coerce.number().int().positive();
const page = z.coerce.number().int().min(1).default(1);
const ipOf = (req: FastifyRequest) => (req.headers['cf-connecting-ip'] as string | undefined) ?? req.ip ?? null;
const startedAt = new Date().toISOString();

type RestartHandler = (app: FastifyInstance, db: Db) => void;
const defaultRestart: RestartHandler = (app, db) => {
  setTimeout(async () => {
    try {
      await app.close();
    } catch {
      // on quitte quand même
    }
    try {
      db.close();
    } catch {
      // base déjà fermée
    }
    process.exit(0);
  }, 500);
};
let restartHandler: RestartHandler = defaultRestart;
/** Pour les tests : remplace la sortie du processus. */
export function setRestartHandler(fn: RestartHandler | null) {
  restartHandler = fn ?? defaultRestart;
}

/** Arrête le serveur proprement ; Docker le relance aussitôt. */
export const restartServer: RestartHandler = (app, db) => restartHandler(app, db);

export const register: RouteModule = (app, ctx) => {
  const { db, requireAdmin } = ctx;
  const log = (req: FastifyRequest, action: string, target: string | null, details?: unknown) => audit(db, action, target, details ?? null, ipOf(req));

  // ---------- Serveur ----------
  app.get('/api/admin/server', async (req) => {
    requireAdmin(req);
    return {
      version: process.env.BREMUS_VERSION ?? 'dev',
      node: process.version,
      pid: process.pid,
      startedAt,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
      docker: !!process.env.BREMUS_VERSION,
    };
  });

  app.post('/api/admin/redemarrer', async (req) => {
    requireAdmin(req);
    log(req, 'Redémarrage du serveur', null);
    restartHandler(app, db);
    return { ok: true, message: 'Redémarrage en cours…' };
  });

  // ---------- Rôles et permissions ----------
  app.get('/api/admin/permissions', async (req) => {
    requireAdmin(req);
    return { roles: ROLES, permissions: PERMISSIONS, roleDefaults: { admin: Object.keys(PERMISSIONS), modo: ['chat.moderate', 'chat.mute', 'chat.reports', 'chat.pin', 'users.view'], membre: [] } };
  });

  // ---------- Comptes ----------
  app.get('/api/admin/users/:id/full', async (req) => {
    requireAdmin(req);
    return userFull(db, z.object({ id }).parse(req.params).id);
  });

  app.patch('/api/admin/users/:id/role', async (req) => {
    requireAdmin(req);
    const { id: userId } = z.object({ id }).parse(req.params);
    const body = z.object({ role: z.enum(ROLES).optional(), permissions: z.array(z.string().max(40)).max(30).optional() }).parse(req.body);
    const r = setRoleAndPermissions(db, userId, body);
    log(req, 'Rôle / permissions modifiés', `${r.username} (#${r.id})`, { rôle: r.role, permissions: r.extraPermissions });
    return r;
  });

  app.post('/api/admin/users/:id/mute', async (req) => {
    requireAdmin(req);
    const { id: userId } = z.object({ id }).parse(req.params);
    const body = z.object({ minutes: z.coerce.number().int().min(1).max(525600), reason: z.string().max(200).optional() }).parse(req.body);
    const r = muteUser(db, userId, body.minutes, body.reason);
    log(req, 'Sourdine', `${r.username} (#${r.id})`, { minutes: body.minutes, motif: body.reason ?? null });
    return r;
  });

  app.delete('/api/admin/users/:id/mute', async (req) => {
    requireAdmin(req);
    const r = unmuteUser(db, z.object({ id }).parse(req.params).id);
    log(req, 'Fin de sourdine', `${r.username} (#${r.id})`);
    return r;
  });

  app.post('/api/admin/users/:id/logout', async (req) => {
    requireAdmin(req);
    const r = logoutEverywhere(db, z.object({ id }).parse(req.params).id);
    log(req, 'Déconnexion de tous les appareils', `${r.username} (#${r.id})`);
    return r;
  });

  // ---------- Joueurs du Top 14 ----------
  app.delete('/api/admin/players/:id', async (req) => {
    requireAdmin(req);
    const { id: playerId } = z.object({ id }).parse(req.params);
    const { force } = z.object({ force: z.enum(['0', '1', 'true', 'false']).optional() }).parse(req.query);
    const r = deletePlayer(db, playerId, force === '1' || force === 'true');
    log(req, 'Joueur supprimé', r.name, { effectifs: r.rostersAffected });
    return r;
  });

  app.post('/api/admin/players/remove-all', async (req) => {
    requireAdmin(req);
    const body = z.object({ confirm: z.literal('RETIRER TOUS LES JOUEURS', { error: 'Tape exactement « RETIRER TOUS LES JOUEURS » pour confirmer' }), force: z.boolean().default(false) }).parse(req.body);
    const r = removeAllPlayers(db, body.force);
    log(req, 'Tous les joueurs retirés', plural(r.removed, 'joueur'), { forcé: body.force, effectifs: r.rostersCleared });
    return r;
  });

  app.post('/api/admin/players/reset', async (req) => {
    requireAdmin(req);
    const body = z
      .object({ mode: z.enum(['top14', 'demo', 'availability', 'prices']), force: z.boolean().default(false), confirm: z.string().max(60).optional() })
      .parse(req.body);
    if ((body.mode === 'demo' || body.mode === 'top14') && body.confirm !== 'REINITIALISER') throw Object.assign(new Error('Tape exactement « REINITIALISER » pour confirmer'), { statusCode: 400 });
    const r = resetPlayers(db, body.mode, body.force);
    log(req, 'Joueurs réinitialisés', body.mode, r);
    if (body.mode === 'top14') void syncAll(db);
    return r;
  });

  app.get('/api/admin/photos/fill', async (req) => {
    requireAdmin(req);
    return photoFillStatus(db);
  });
  app.post('/api/admin/photos/fill', async (req) => {
    requireAdmin(req);
    log(req, 'Remplissage des photos lancé', null);
    return startPhotoFill(db);
  });
  app.delete('/api/admin/photos/fill', async (req) => {
    requireAdmin(req);
    return stopPhotoFill(db);
  });

  // ---------- Chat et modération ----------
  app.get('/api/admin/chat/messages', async (req) => {
    requireAdmin(req);
    const q = z
      .object({
        room: z.enum(['all', 'general', 'ligues']).default('all'),
        q: z.string().trim().max(100).optional(),
        userId: z.coerce.number().int().positive().optional(),
        page,
        pageSize: z.coerce.number().int().min(5).max(200).default(50),
      })
      .parse(req.query);
    return adminChatMessages(db, q);
  });

  app.delete('/api/admin/chat/messages/:id', async (req) => {
    requireAdmin(req);
    const { id: messageId } = z.object({ id }).parse(req.params);
    const r = deleteChatMessage(db, null, messageId, 'Admin');
    log(req, 'Message du salon général supprimé', `message #${messageId}`, r.text ? r.text.slice(0, 300) : undefined);
    return { deleted: true, id: messageId };
  });

  app.get('/api/admin/chat/settings', async (req) => {
    requireAdmin(req);
    return chatSettings(db);
  });

  app.put('/api/admin/chat/settings', async (req) => {
    requireAdmin(req);
    const body = z
      .object({
        filterWords: z.array(z.string().max(60)).max(500).optional(),
        filterMode: z.enum(['mask', 'block']).optional(),
        slowModeSeconds: z.coerce.number().int().min(0).max(3600).optional(),
        generalClosed: z.boolean().optional(),
        closedMessage: z.string().max(300).optional(),
      })
      .parse(req.body);
    const r = saveChatSettings(db, body);
    log(req, 'Réglages du chat', null, { mots: r.filterWords.length, mode: r.filterMode, modeLent: r.slowModeSeconds, fermé: r.generalClosed });
    return r;
  });

  app.get('/api/admin/chat/reports', async (req) => {
    requireAdmin(req);
    const { status } = z.object({ status: z.enum(['open', 'resolved', 'dismissed', 'all']).default('open') }).parse(req.query);
    return listReports(db, status, 300);
  });

  app.post('/api/admin/chat/reports/:id/resolve', async (req) => {
    requireAdmin(req);
    const { id: reportId } = z.object({ id }).parse(req.params);
    const body = z
      .object({ action: z.enum(['dismiss', 'delete', 'delete_mute']), minutes: z.coerce.number().int().min(1).max(525600).optional(), note: z.string().max(200).optional() })
      .parse(req.body);
    const r = resolveReport(db, reportId, body, 'Admin');
    log(req, 'Signalement traité', `signalement #${reportId}`, r.resolution);
    return r;
  });

  // ---------- Journal ----------
  app.get('/api/admin/journal', async (req) => {
    requireAdmin(req);
    const q = z
      .object({
        type: z.string().max(20).optional(),
        q: z.string().trim().max(100).optional(),
        userId: z.coerce.number().int().positive().optional(),
        page,
        pageSize: z.coerce.number().int().min(5).max(200).default(50),
      })
      .parse(req.query);
    return listJournal(db, { ...q, type: q.type && q.type in JOURNAL_TYPES ? q.type : undefined });
  });

  // ---------- Statistiques ----------
  app.get('/api/admin/statistiques', async (req) => {
    requireAdmin(req);
    return serverStats(db);
  });

  // ---------- Base de données (lecture seule) ----------
  app.get('/api/admin/db/tables', async (req) => {
    requireAdmin(req);
    return dbTables(db);
  });

  app.get('/api/admin/db/tables/:name', async (req) => {
    requireAdmin(req);
    const { name } = z.object({ name: z.string().regex(/^[a-z_][a-z0-9_]*$/i).max(64) }).parse(req.params);
    const q = z
      .object({
        q: z.string().trim().max(100).optional(),
        page,
        pageSize: z.coerce.number().int().min(5).max(200).default(50),
        sort: z.string().max(64).optional(),
        dir: z.enum(['asc', 'desc']).default('desc'),
      })
      .parse(req.query);
    return dbRows(db, name, q);
  });

  app.get('/api/admin/db/backup', async (req, reply) => {
    requireAdmin(req);
    const b = createBackup(db);
    const file = resolveBackup(b.name);
    log(req, 'Sauvegarde téléchargée', b.name);
    return reply
      .header('content-disposition', `attachment; filename="${b.name}"`)
      .header('content-length', String(file.size))
      .header('cache-control', 'no-store')
      .type('application/octet-stream')
      .send(file.stream());
  });
};
