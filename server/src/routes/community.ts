// Communauté (salon général, messages privés, amis, annuaire) et outils de modération dans l'appli (/api/mod).
import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { updatePlayer, excludeMember, renameLeague } from '../services/adminConsole.ts';
import {
  acceptFriendRequest,
  blockUser,
  cancelFriendRequest,
  chatSettings,
  declineFriendRequest,
  deleteChatMessage,
  directory,
  editMessage,
  listBlocked,
  listConversations,
  listDirect,
  listFriends,
  listGeneral,
  markGeneralRead,
  notificationSummary,
  postGeneral,
  removeFriend,
  reportMessage,
  saveChatSettings,
  sendDirect,
  sendFriendRequest,
  toggleReaction,
  unblockUser,
  userProfile,
} from '../services/community.ts';
import { journal, userLabel } from '../services/journal.ts';
import { listReports, moderationCard, muteUser, resolveReport, targetUser, unmuteUser } from '../services/moderation.ts';
import { assertCanSanction, effectivePermissions, PERMISSIONS, requirePerm, roleOf } from '../services/roles.ts';
import type { UserRow } from '../services/users.ts';
import type { RouteModule } from './context.ts';

const id = z.coerce.number().int().positive();
const cursor = z.object({
  after: z.coerce.number().int().min(0).optional(),
  before: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});
const text = z.string().max(5000);
const ipOf = (req: FastifyRequest) => (req.headers['cf-connecting-ip'] as string | undefined) ?? req.ip ?? null;
const modActor = (u: UserRow) => ({ type: roleOf(u) === 'membre' ? ('user' as const) : ('modo' as const), id: u.id, name: u.username });

export const register: RouteModule = (app, ctx) => {
  const { db, currentUser } = ctx;

  // ---------- Salon général ----------
  app.get('/api/chat/general/messages', async (req) => listGeneral(db, currentUser(req), cursor.parse(req.query)));

  app.post('/api/chat/general/messages', async (req) => {
    const me = currentUser(req);
    const body = z.object({ text, replyTo: id.nullish() }).parse(req.body);
    return postGeneral(db, me, body);
  });

  app.post('/api/chat/general/read', async (req) => {
    const body = z.object({ lastId: z.coerce.number().int().min(0).optional() }).parse(req.body ?? {});
    return markGeneralRead(db, currentUser(req), body.lastId);
  });

  app.post('/api/chat/messages/:id/reactions', async (req) => {
    const { id: messageId } = z.object({ id }).parse(req.params);
    const { emoji } = z.object({ emoji: z.string().min(1).max(32) }).parse(req.body);
    return toggleReaction(db, currentUser(req), messageId, emoji);
  });

  app.patch('/api/chat/messages/:id', async (req) => {
    const { id: messageId } = z.object({ id }).parse(req.params);
    const body = z.object({ text }).parse(req.body);
    return editMessage(db, currentUser(req), messageId, body.text);
  });

  app.delete('/api/chat/messages/:id', async (req) => {
    const me = currentUser(req);
    const { id: messageId } = z.object({ id }).parse(req.params);
    const r = deleteChatMessage(db, me, messageId, me.username);
    if (r.authorId !== me.id && r.text) {
      journal(db, { type: 'moderation', actor: modActor(me), action: 'Message du salon général supprimé', target: `message #${messageId}`, details: r.text.slice(0, 300), ip: ipOf(req) });
    }
    return { deleted: true, id: messageId };
  });

  app.post('/api/chat/messages/:id/report', async (req) => {
    const me = currentUser(req);
    const { id: messageId } = z.object({ id }).parse(req.params);
    const { reason } = z.object({ reason: z.string().max(300) }).parse(req.body);
    const r = reportMessage(db, me, messageId, reason);
    journal(db, { type: 'chat', actor: { type: 'user', id: me.id, name: me.username }, action: 'Message signalé', target: `message #${messageId}`, details: reason, ip: ipOf(req) });
    return r;
  });

  // ---------- Messages privés ----------
  app.get('/api/dm', async (req) => listConversations(db, currentUser(req)));

  app.get('/api/dm/:userId/messages', async (req) => {
    const { userId } = z.object({ userId: id }).parse(req.params);
    return listDirect(db, currentUser(req), userId, cursor.parse(req.query));
  });

  app.post('/api/dm/:userId/messages', async (req) => {
    const { userId } = z.object({ userId: id }).parse(req.params);
    const body = z.object({ text }).parse(req.body);
    return sendDirect(db, currentUser(req), userId, body.text);
  });

  // ---------- Amis ----------
  app.get('/api/friends', async (req) => listFriends(db, currentUser(req)));

  app.post('/api/friends/requests', async (req) => {
    const { username } = z.object({ username: z.string().trim().min(1).max(60) }).parse(req.body);
    return sendFriendRequest(db, currentUser(req), username);
  });
  app.post('/api/friends/requests/:id/accept', async (req) => acceptFriendRequest(db, currentUser(req), z.object({ id }).parse(req.params).id));
  app.post('/api/friends/requests/:id/decline', async (req) => declineFriendRequest(db, currentUser(req), z.object({ id }).parse(req.params).id));
  app.delete('/api/friends/requests/:id', async (req) => cancelFriendRequest(db, currentUser(req), z.object({ id }).parse(req.params).id));
  app.delete('/api/friends/:userId', async (req) => removeFriend(db, currentUser(req), z.object({ userId: id }).parse(req.params).userId));

  // ---------- Annuaire, profils, blocages ----------
  app.get('/api/users', async (req) => {
    const q = z.object({ q: z.string().max(60).optional(), limit: z.coerce.number().int().min(1).max(100).optional() }).parse(req.query);
    return directory(db, currentUser(req), q.q ?? '', q.limit);
  });
  app.get('/api/users/blocked', async (req) => listBlocked(db, currentUser(req)));
  app.get('/api/users/:id', async (req) => userProfile(db, currentUser(req), z.object({ id }).parse(req.params).id));
  app.post('/api/users/:id/block', async (req) => blockUser(db, currentUser(req), z.object({ id }).parse(req.params).id));
  app.delete('/api/users/:id/block', async (req) => unblockUser(db, currentUser(req), z.object({ id }).parse(req.params).id));

  app.get('/api/notifications/summary', async (req) => notificationSummary(db, currentUser(req)));

  // ---------- Modération dans l'appli (modos et membres avec permissions) ----------
  app.get('/api/mod/me', async (req) => {
    const me = currentUser(req);
    return { role: roleOf(me), permissions: effectivePermissions(me), catalog: PERMISSIONS };
  });

  app.get('/api/mod/reports', async (req) => {
    requirePerm(currentUser(req), 'chat.reports');
    const { status } = z.object({ status: z.enum(['open', 'resolved', 'dismissed', 'all']).default('open') }).parse(req.query);
    return listReports(db, status);
  });

  app.post('/api/mod/reports/:id/resolve', async (req) => {
    const me = currentUser(req);
    requirePerm(me, 'chat.reports');
    const { id: reportId } = z.object({ id }).parse(req.params);
    const body = z
      .object({
        action: z.enum(['dismiss', 'delete', 'delete_mute']),
        minutes: z.coerce.number().int().min(1).max(525600).optional(),
        note: z.string().max(200).optional(),
      })
      .parse(req.body);
    if (body.action !== 'dismiss') requirePerm(me, 'chat.moderate');
    if (body.action === 'delete_mute') {
      requirePerm(me, 'chat.mute');
      const report = db.prepare('SELECT author_id FROM chat_reports WHERE id = ?').get(reportId) as { author_id: number | null } | undefined;
      if (report?.author_id) assertCanSanction(me, targetUser(db, report.author_id));
    }
    const r = resolveReport(db, reportId, body, me.username);
    journal(db, { type: 'moderation', actor: modActor(me), action: 'Signalement traité', target: `signalement #${reportId}`, details: r.resolution, ip: ipOf(req) });
    return r;
  });

  app.get('/api/mod/users/:id', async (req) => {
    requirePerm(currentUser(req), 'users.view');
    return moderationCard(db, z.object({ id }).parse(req.params).id);
  });

  app.post('/api/mod/users/:id/mute', async (req) => {
    const me = currentUser(req);
    requirePerm(me, 'chat.mute');
    const { id: userId } = z.object({ id }).parse(req.params);
    const body = z.object({ minutes: z.coerce.number().int().min(1).max(525600), reason: z.string().max(200).optional() }).parse(req.body);
    const target = targetUser(db, userId);
    assertCanSanction(me, target);
    const r = muteUser(db, userId, body.minutes, body.reason);
    journal(db, { type: 'moderation', actor: modActor(me), action: 'Sourdine', target: userLabel(target), details: { minutes: body.minutes, motif: body.reason ?? null }, ip: ipOf(req) });
    return r;
  });

  app.delete('/api/mod/users/:id/mute', async (req) => {
    const me = currentUser(req);
    requirePerm(me, 'chat.mute');
    const target = targetUser(db, z.object({ id }).parse(req.params).id);
    assertCanSanction(me, target);
    const r = unmuteUser(db, target.id);
    journal(db, { type: 'moderation', actor: modActor(me), action: 'Fin de sourdine', target: userLabel(target), ip: ipOf(req) });
    return r;
  });

  app.delete('/api/mod/messages/:id', async (req) => {
    const me = currentUser(req);
    requirePerm(me, 'chat.moderate');
    const { id: messageId } = z.object({ id }).parse(req.params);
    const r = deleteChatMessage(db, me, messageId, me.username);
    journal(db, { type: 'moderation', actor: modActor(me), action: 'Message du salon général supprimé', target: `message #${messageId}`, details: r.text.slice(0, 300), ip: ipOf(req) });
    return { deleted: true, id: messageId };
  });

  app.get('/api/mod/chat', async (req) => {
    requirePerm(currentUser(req), 'chat.moderate');
    const s = chatSettings(db);
    return { slowModeSeconds: s.slowModeSeconds, generalClosed: s.generalClosed, closedMessage: s.closedMessage };
  });

  app.patch('/api/mod/chat', async (req) => {
    const me = currentUser(req);
    requirePerm(me, 'chat.moderate');
    const body = z
      .object({ slowModeSeconds: z.coerce.number().int().min(0).max(3600).optional(), generalClosed: z.boolean().optional(), closedMessage: z.string().max(300).optional() })
      .parse(req.body);
    const s = saveChatSettings(db, body);
    journal(db, { type: 'moderation', actor: modActor(me), action: 'Réglages du salon général', details: body, ip: ipOf(req) });
    return { slowModeSeconds: s.slowModeSeconds, generalClosed: s.generalClosed, closedMessage: s.closedMessage };
  });

  app.patch('/api/mod/players/:id', async (req) => {
    const me = currentUser(req);
    requirePerm(me, 'players.manage');
    const { id: playerId } = z.object({ id }).parse(req.params);
    const body = z.object({ price: z.coerce.number().int().min(1).max(500).optional(), unavailable: z.boolean().optional() }).parse(req.body);
    const r = updatePlayer(db, playerId, body);
    journal(db, { type: 'joueurs', actor: modActor(me), action: 'Joueur modifié', target: `joueur #${playerId}`, details: body, ip: ipOf(req) });
    return r;
  });

  app.patch('/api/mod/leagues/:id', async (req) => {
    const me = currentUser(req);
    requirePerm(me, 'leagues.manage');
    const { id: leagueId } = z.object({ id }).parse(req.params);
    const { name } = z.object({ name: z.string().trim().min(2).max(40) }).parse(req.body);
    const r = renameLeague(db, leagueId, name);
    journal(db, { type: 'ligue', actor: modActor(me), action: 'Ligue renommée', target: `ligue #${leagueId}`, details: name, ip: ipOf(req) });
    return r;
  });

  app.delete('/api/mod/leagues/:id/members/:memberId', async (req) => {
    const me = currentUser(req);
    requirePerm(me, 'leagues.manage');
    const p = z.object({ id, memberId: id }).parse(req.params);
    const r = excludeMember(db, p.id, p.memberId);
    journal(db, { type: 'ligue', actor: modActor(me), action: 'Manager exclu', target: `ligue #${p.id}`, details: { manager: p.memberId }, ip: ipOf(req) });
    return r;
  });
};
