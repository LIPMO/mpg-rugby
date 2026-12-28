// Modération : sourdine, signalements, fiche de modération. Utilisé par /api/mod (modos) et /api/admin.
import { all, type Db, get, run } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { deleteChatMessage, userStats } from './community.ts';
import { notifyUser } from './notifications.ts';
import { effectivePermissions, explicitPermissions, mutedUntil, roleOf } from './roles.ts';
import type { UserRow } from './users.ts';
import { plural } from '../text.ts';

export function targetUser(db: Db, id: number) {
  const u = get<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [id]);
  if (!u) throw notFound('Compte introuvable');
  return u;
}

export function muteUser(db: Db, userId: number, minutes: number, reason: string | null | undefined) {
  const u = targetUser(db, userId);
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > 60 * 24 * 365) throw badRequest('Durée invalide (1 minute à 1 an)');
  const until = new Date(Date.now() + minutes * 60_000).toISOString();
  run(db, 'UPDATE users SET muted_until = ?, muted_reason = ? WHERE id = ?', [until, reason?.trim().slice(0, 200) || null, userId]);
  notifyUser(db, userId, {
    kind: 'moderation',
    title: '🔇 Tu es en sourdine',
    body: `Tu ne peux plus écrire dans le salon général pendant ${formatDuration(minutes)}${reason ? ` (motif : ${reason.trim()})` : ''}.`,
    link: '/bar',
  });
  return { id: u.id, username: u.username, mutedUntil: until };
}

export function unmuteUser(db: Db, userId: number) {
  const u = targetUser(db, userId);
  run(db, 'UPDATE users SET muted_until = NULL, muted_reason = NULL WHERE id = ?', [userId]);
  return { id: u.id, username: u.username, mutedUntil: null };
}

export function formatDuration(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 60 * 24) return `${Math.round(minutes / 60)} h`;
  return plural(Math.round(minutes / 60 / 24), 'jour');
}

export function listReports(db: Db, status: 'open' | 'resolved' | 'dismissed' | 'all' = 'open', limit = 100) {
  const where = status === 'all' ? '' : 'WHERE r.status = ?';
  return {
    reports: all(
      db,
      `SELECT r.id, r.message_id AS messageId, r.message_text AS messageText, r.reason, r.status, r.resolution, r.resolved_by AS resolvedBy,
              r.resolved_at AS resolvedAt, r.created_at AS createdAt,
              r.reporter_id AS reporterId, rep.username AS reporter, r.author_id AS authorId, au.username AS author,
              (SELECT deleted_at IS NOT NULL FROM chat_messages WHERE id = r.message_id) AS messageDeleted
         FROM chat_reports r
         LEFT JOIN users rep ON rep.id = r.reporter_id
         LEFT JOIN users au ON au.id = r.author_id
         ${where} ORDER BY r.id DESC LIMIT ?`,
      status === 'all' ? [limit] : [status, limit],
    ),
  };
}

export function resolveReport(
  db: Db,
  id: number,
  input: { action: 'dismiss' | 'delete' | 'delete_mute'; minutes?: number; note?: string },
  by: string,
) {
  const r = get<{ id: number; message_id: number | null; author_id: number | null; status: string }>(db, 'SELECT * FROM chat_reports WHERE id = ?', [id]);
  if (!r) throw notFound('Signalement introuvable');
  if (r.status !== 'open') throw badRequest('Ce signalement est déjà traité');
  const now = new Date().toISOString();
  let resolution = 'Classé sans suite';
  if (input.action !== 'dismiss') {
    if (r.message_id) deleteChatMessage(db, null, r.message_id, by);
    resolution = 'Message supprimé';
    if (input.action === 'delete_mute' && r.author_id) {
      const minutes = input.minutes ?? 60;
      muteUser(db, r.author_id, minutes, input.note ?? 'Message signalé');
      resolution += ` + sourdine ${formatDuration(minutes)}`;
    }
  }
  if (input.note) resolution += ` — ${input.note.slice(0, 200)}`;
  const status = input.action === 'dismiss' ? 'dismissed' : 'resolved';
  // Tous les signalements ouverts du même message sont clos ensemble.
  run(db, "UPDATE chat_reports SET status = ?, resolution = ?, resolved_by = ?, resolved_at = ? WHERE status = 'open' AND (id = ? OR (message_id IS NOT NULL AND message_id = ?))", [
    status, resolution, by, now, id, r.message_id,
  ]);
  return { id, status, resolution };
}

/** Fiche de modération (pour un modo : pas de données privées). */
export function moderationCard(db: Db, userId: number) {
  const u = targetUser(db, userId);
  return {
    id: u.id,
    username: u.username,
    role: roleOf(u),
    createdAt: u.created_at,
    lastSeen: u.last_seen_at ?? null,
    suspended: !!u.suspended,
    mutedUntil: mutedUntil(u),
    mutedReason: mutedUntil(u) ? (u.muted_reason ?? null) : null,
    permissions: effectivePermissions(u),
    extraPermissions: explicitPermissions(u),
    stats: userStats(db, u.id),
    recentMessages: all(
      db,
      "SELECT id, text, created_at AS createdAt, deleted_at IS NOT NULL AS deleted FROM chat_messages WHERE user_id = ? ORDER BY id DESC LIMIT 20",
      [u.id],
    ),
    reports: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM chat_reports WHERE author_id = ?', [u.id])!.n,
  };
}
