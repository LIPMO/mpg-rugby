// Communauté du serveur : salon général, messages privés, amis, annuaire, blocages, présence.
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest, forbidden, HttpError, notFound } from '../errors.ts';
import { getSetting, setSetting } from './adminConsole.ts';
import { notifyUser } from './notifications.ts';
import { hasPerm, isStaff, mutedUntil, roleOf } from './roles.ts';
import type { UserRow } from './users.ts';

export const ONLINE_MS = 2 * 60_000;
export const EDIT_WINDOW_MS = 15 * 60_000;
const FLOOD_MAX = 5;
const FLOOD_WINDOW_MS = 10_000;

const iso = (ms: number) => new Date(ms).toISOString();
export const isOnline = (lastSeen: string | null | undefined) => !!lastSeen && new Date(lastSeen).getTime() > Date.now() - ONLINE_MS;

export function onlineCount(db: Db) {
  return get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM users WHERE last_seen_at > ? AND suspended = 0', [iso(Date.now() - ONLINE_MS)])!.n;
}

// ---------------------------------------------------------------- Réglages du chat

export interface ChatSettings {
  filterWords: string[];
  filterMode: 'mask' | 'block';
  slowModeSeconds: number;
  generalClosed: boolean;
  closedMessage: string;
}

const DEFAULT_CHAT_SETTINGS: ChatSettings = { filterWords: [], filterMode: 'mask', slowModeSeconds: 0, generalClosed: false, closedMessage: '' };

export function chatSettings(db: Db): ChatSettings {
  return { ...DEFAULT_CHAT_SETTINGS, ...(getSetting<Partial<ChatSettings>>(db, 'chat') ?? {}) };
}

export function saveChatSettings(db: Db, patch: Partial<ChatSettings>) {
  const next = { ...chatSettings(db), ...patch };
  next.filterWords = [...new Set(next.filterWords.map((w) => w.trim().toLowerCase()).filter((w) => w.length > 0 && w.length <= 60))].slice(0, 500);
  next.slowModeSeconds = Math.max(0, Math.min(3600, Math.round(next.slowModeSeconds)));
  next.closedMessage = next.closedMessage.slice(0, 300);
  setSetting(db, 'chat', next);
  return next;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Filtre de mots : masque par ★★★ ou refuse le message selon le réglage. */
export function applyFilter(db: Db, text: string): string {
  const { filterWords, filterMode } = chatSettings(db);
  if (!filterWords.length) return text;
  // On compare lettre par lettre sur une version sans accents ni majuscules.
  const chars = [...text];
  const foldedChars = chars.map((c) => fold(c) || c);
  const folded = foldedChars.join('');
  const starts: number[] = [];
  let pos = 0;
  for (const fc of foldedChars) {
    starts.push(pos);
    pos += fc.length;
  }
  const masked = new Array<boolean>(chars.length).fill(false);
  let hit = false;
  for (const word of filterWords) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(fold(word))}(?![\\p{L}\\p{N}])`, 'gu');
    let m: RegExpExecArray | null;
    while ((m = re.exec(folded))) {
      hit = true;
      const end = m.index + m[0].length;
      starts.forEach((s, i) => {
        if (s >= m!.index && s < end) masked[i] = true;
      });
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  if (!hit) return text;
  if (filterMode === 'block') throw badRequest('Ton message contient un mot interdit sur ce serveur');
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    if (masked[i]) {
      if (i === 0 || !masked[i - 1]) out += '★★★';
    } else out += chars[i];
  }
  return out;
}

function cleanText(text: string, max = 1000) {
  const t = text.replace(/\r\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
  if (!t) throw badRequest('Le message est vide');
  if (t.length > max) throw badRequest(`Message trop long (${max} caractères maximum)`);
  return t;
}

function assertNotMuted(user: UserRow) {
  const until = mutedUntil(user);
  if (until) {
    const when = new Date(until).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
    const why = user.muted_reason ? ` (motif : ${user.muted_reason})` : '';
    throw forbidden(`Tu es en sourdine jusqu’au ${when}${why}. Tu peux encore écrire en privé à l’équipe de modération.`);
  }
}

// ---------------------------------------------------------------- Blocages et amitiés

export function isBlockedBetween(db: Db, a: number, b: number) {
  return !!get(db, 'SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)', [a, b, b, a]);
}

export function areFriends(db: Db, a: number, b: number) {
  return !!get(db, 'SELECT 1 FROM friendships WHERE user_a = ? AND user_b = ?', [Math.min(a, b), Math.max(a, b)]);
}

export type FriendStatus = 'none' | 'friends' | 'incoming' | 'outgoing';

export function friendStatus(db: Db, me: number, other: number): FriendStatus {
  if (areFriends(db, me, other)) return 'friends';
  if (get(db, 'SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?', [other, me])) return 'incoming';
  if (get(db, 'SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?', [me, other])) return 'outgoing';
  return 'none';
}

function userById(db: Db, id: number) {
  const u = get<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [id]);
  if (!u) throw notFound('Joueur introuvable');
  return u;
}

// ---------------------------------------------------------------- Salon général

interface ChatRow {
  id: number;
  user_id: number;
  username: string;
  role: string;
  text: string;
  reply_to_id: number | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
}

function formatMessages(db: Db, rows: ChatRow[], meId: number) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const reacts = all<{ message_id: number; emoji: string; n: number; mine: number }>(
    db,
    `SELECT message_id, emoji, COUNT(*) AS n, MAX(user_id = ?) AS mine
       FROM chat_reactions WHERE message_id IN (${ids.map(() => '?').join(',')}) GROUP BY message_id, emoji ORDER BY MIN(created_at)`,
    [meId, ...ids],
  );
  const replyIds = [...new Set(rows.map((r) => r.reply_to_id).filter((x): x is number => !!x))];
  const replies = new Map<number, { id: number; username: string; text: string }>();
  if (replyIds.length) {
    for (const r of all<{ id: number; username: string; text: string; deleted_at: string | null }>(
      db,
      `SELECT c.id, u.username, c.text, c.deleted_at FROM chat_messages c JOIN users u ON u.id = c.user_id WHERE c.id IN (${replyIds.map(() => '?').join(',')})`,
      replyIds,
    )) {
      replies.set(r.id, { id: r.id, username: r.username, text: r.deleted_at ? 'Message supprimé' : r.text.slice(0, 160) });
    }
  }
  return rows.map((r) => ({
    id: r.id,
    user: { id: r.user_id, username: r.username, role: roleOf(r), photoUrl: null as string | null },
    text: r.deleted_at ? '' : r.text,
    createdAt: r.created_at,
    editedAt: r.edited_at,
    deleted: !!r.deleted_at,
    replyTo: r.reply_to_id ? (replies.get(r.reply_to_id) ?? { id: r.reply_to_id, username: '', text: 'Message supprimé' }) : null,
    reactions: reacts.filter((x) => x.message_id === r.id).map((x) => ({ emoji: x.emoji, count: x.n, mine: !!x.mine })),
  }));
}

const CHAT_SELECT = `SELECT c.id, c.user_id, u.username, u.role, c.text, c.reply_to_id, c.created_at, c.edited_at, c.deleted_at
                       FROM chat_messages c JOIN users u ON u.id = c.user_id`;

export function listGeneral(db: Db, me: UserRow, opts: { after?: number; before?: number; limit?: number }) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  let rows: ChatRow[];
  if (opts.after !== undefined) {
    rows = all<ChatRow>(db, `${CHAT_SELECT} WHERE c.room = 'general' AND c.id > ? ORDER BY c.id ASC LIMIT ?`, [opts.after, limit]);
  } else if (opts.before !== undefined) {
    rows = all<ChatRow>(db, `${CHAT_SELECT} WHERE c.room = 'general' AND c.id < ? ORDER BY c.id DESC LIMIT ?`, [opts.before, limit]).reverse();
  } else {
    rows = all<ChatRow>(db, `${CHAT_SELECT} WHERE c.room = 'general' ORDER BY c.id DESC LIMIT ?`, [limit]).reverse();
  }
  const blocked = new Set(all<{ blocked_id: number }>(db, 'SELECT blocked_id FROM user_blocks WHERE blocker_id = ?', [me.id]).map((b) => b.blocked_id));
  const visible = blocked.size ? rows.filter((r) => !blocked.has(r.user_id)) : rows;
  const s = chatSettings(db);
  return {
    messages: formatMessages(db, visible, me.id),
    online: onlineCount(db),
    closed: s.generalClosed,
    closedMessage: s.generalClosed ? s.closedMessage || 'Le salon général est fermé pour le moment.' : null,
    slowModeSeconds: s.slowModeSeconds,
  };
}

function oneMessage(db: Db, id: number, meId: number) {
  const row = get<ChatRow>(db, `${CHAT_SELECT} WHERE c.id = ?`, [id]);
  if (!row) throw notFound('Message introuvable');
  return formatMessages(db, [row], meId)[0];
}

export function postGeneral(db: Db, me: UserRow, input: { text: string; replyTo?: number | null }) {
  assertNotMuted(me);
  const s = chatSettings(db);
  const exempt = hasPerm(me, 'chat.pin');
  if (s.generalClosed && !exempt) throw forbidden(s.closedMessage || 'Le salon général est fermé pour le moment');
  if (!exempt) {
    const floodCount = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM chat_messages WHERE user_id = ? AND created_at > ?', [me.id, iso(Date.now() - FLOOD_WINDOW_MS)])!.n;
    if (floodCount >= FLOOD_MAX) throw new HttpError(429, 'Doucement ! Attends quelques secondes avant d’écrire à nouveau');
    if (s.slowModeSeconds > 0) {
      const last = get<{ last: string | null }>(db, 'SELECT MAX(created_at) AS last FROM chat_messages WHERE user_id = ?', [me.id])!.last;
      const wait = last ? Math.ceil((new Date(last).getTime() + s.slowModeSeconds * 1000 - Date.now()) / 1000) : 0;
      if (wait > 0) throw new HttpError(429, `Mode lent : attends encore ${wait} s avant ton prochain message`);
    }
  }
  const text = applyFilter(db, cleanText(input.text));
  let replyTo: number | null = null;
  if (input.replyTo) {
    const target = get<{ id: number }>(db, "SELECT id FROM chat_messages WHERE id = ? AND room = 'general'", [input.replyTo]);
    if (!target) throw badRequest('Le message auquel tu réponds n’existe plus');
    replyTo = target.id;
  }
  const { lastId } = run(db, "INSERT INTO chat_messages (room, user_id, text, reply_to_id) VALUES ('general', ?, ?, ?)", [me.id, text, replyTo]);
  run(db, 'UPDATE users SET chat_read_id = ? WHERE id = ?', [lastId, me.id]);
  return oneMessage(db, lastId, me.id);
}

function chatMessage(db: Db, id: number) {
  const m = get<{ id: number; user_id: number; text: string; created_at: string; deleted_at: string | null }>(
    db,
    'SELECT id, user_id, text, created_at, deleted_at FROM chat_messages WHERE id = ?',
    [id],
  );
  if (!m) throw notFound('Message introuvable');
  return m;
}

export function toggleReaction(db: Db, me: UserRow, messageId: number, emoji: string) {
  const m = chatMessage(db, messageId);
  if (m.deleted_at) throw badRequest('Ce message a été supprimé');
  const e = emoji.trim();
  if (!e || [...e].length > 8 || /[\p{L}\p{N}\s<>]/u.test(e)) throw badRequest('Réaction invalide');
  if (get(db, 'SELECT 1 FROM chat_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?', [messageId, me.id, e])) {
    run(db, 'DELETE FROM chat_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?', [messageId, me.id, e]);
  } else {
    const mine = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM chat_reactions WHERE message_id = ? AND user_id = ?', [messageId, me.id])!.n;
    if (mine >= 6) throw badRequest('6 réactions maximum par message');
    run(db, 'INSERT INTO chat_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)', [messageId, me.id, e]);
  }
  return oneMessage(db, messageId, me.id);
}

export function editMessage(db: Db, me: UserRow, messageId: number, text: string) {
  const m = chatMessage(db, messageId);
  if (m.user_id !== me.id) throw forbidden('Tu ne peux modifier que tes propres messages');
  if (m.deleted_at) throw badRequest('Ce message a été supprimé');
  if (new Date(m.created_at).getTime() < Date.now() - EDIT_WINDOW_MS) throw badRequest('Un message ne peut plus être modifié après 15 minutes');
  assertNotMuted(me);
  const clean = applyFilter(db, cleanText(text));
  run(db, 'UPDATE chat_messages SET text = ?, edited_at = ? WHERE id = ?', [clean, new Date().toISOString(), messageId]);
  return oneMessage(db, messageId, me.id);
}

/** Suppression : l'auteur, ou un membre de la modération (chat.moderate). me = null : l'admin. */
export function deleteChatMessage(db: Db, me: UserRow | null, messageId: number, by: string) {
  const m = chatMessage(db, messageId);
  if (me && m.user_id !== me.id && !hasPerm(me, 'chat.moderate')) throw forbidden('Tu ne peux supprimer que tes propres messages');
  if (m.deleted_at) return { deleted: true, id: messageId, authorId: m.user_id, text: '' };
  run(db, 'UPDATE chat_messages SET deleted_at = ?, deleted_by = ?, text = ? WHERE id = ?', [new Date().toISOString(), by, '', messageId]);
  run(db, 'DELETE FROM chat_reactions WHERE message_id = ?', [messageId]);
  return { deleted: true, id: messageId, authorId: m.user_id, text: m.text };
}

export function reportMessage(db: Db, me: UserRow, messageId: number, reason: string) {
  const m = chatMessage(db, messageId);
  if (m.deleted_at) throw badRequest('Ce message a déjà été supprimé');
  if (m.user_id === me.id) throw badRequest('Tu ne peux pas signaler ton propre message');
  if (get(db, "SELECT 1 FROM chat_reports WHERE message_id = ? AND reporter_id = ? AND status = 'open'", [messageId, me.id])) {
    throw badRequest('Tu as déjà signalé ce message, la modération va regarder');
  }
  const r = reason.trim();
  if (!r) throw badRequest('Indique le motif du signalement');
  const { lastId } = run(db, 'INSERT INTO chat_reports (message_id, reporter_id, author_id, message_text, reason) VALUES (?, ?, ?, ?, ?)', [
    messageId, me.id, m.user_id, m.text, r.slice(0, 300),
  ]);
  for (const staff of all<{ id: number; role: string; permissions: string }>(db, "SELECT id, role, permissions FROM users WHERE role <> 'membre' OR permissions LIKE '%chat.reports%'")) {
    if (hasPerm(staff, 'chat.reports') && staff.id !== me.id) {
      notifyUser(db, staff.id, { kind: 'report', title: '🚩 Nouveau signalement', body: `${me.username} : ${r.slice(0, 120)}`, link: '/moderation' });
    }
  }
  return { reported: true, id: lastId };
}

export function markGeneralRead(db: Db, me: UserRow, lastId?: number) {
  const max = get<{ id: number | null }>(db, "SELECT MAX(id) AS id FROM chat_messages WHERE room = 'general'")!.id ?? 0;
  const target = Math.min(lastId ?? max, max);
  run(db, 'UPDATE users SET chat_read_id = MAX(chat_read_id, ?) WHERE id = ?', [target, me.id]);
  return { lastReadId: Math.max(target, me.chat_read_id ?? 0) };
}

// ---------------------------------------------------------------- Messages privés

function canWrite(db: Db, me: UserRow, other: UserRow) {
  if (me.id === other.id) throw badRequest('Tu ne peux pas t’écrire à toi-même');
  if (isBlockedBetween(db, me.id, other.id)) throw forbidden('Impossible d’écrire à ce joueur');
  if (other.suspended) throw forbidden('Ce compte est suspendu');
  if (isStaff(me) || isStaff(other) || areFriends(db, me.id, other.id)) return;
  throw forbidden('Tu dois être ami avec ce joueur pour lui écrire en privé');
}

export function listConversations(db: Db, me: UserRow) {
  const rows = all<{ other: number; last_id: number }>(
    db,
    `SELECT CASE WHEN from_id = ? THEN to_id ELSE from_id END AS other, MAX(id) AS last_id
       FROM direct_messages WHERE from_id = ? OR to_id = ? GROUP BY other ORDER BY last_id DESC LIMIT 200`,
    [me.id, me.id, me.id],
  );
  return {
    conversations: rows.map((r) => {
      const u = get<{ id: number; username: string; role: string; last_seen_at: string | null }>(db, 'SELECT id, username, role, last_seen_at FROM users WHERE id = ?', [r.other])!;
      const last = get<{ text: string; created_at: string; from_id: number }>(db, 'SELECT text, created_at, from_id FROM direct_messages WHERE id = ?', [r.last_id])!;
      const unread = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM direct_messages WHERE from_id = ? AND to_id = ? AND read_at IS NULL', [r.other, me.id])!.n;
      return {
        user: { id: u.id, username: u.username, role: roleOf(u), online: isOnline(u.last_seen_at) },
        lastMessage: { text: last.text, createdAt: last.created_at, fromMe: last.from_id === me.id },
        unread,
      };
    }),
  };
}

type DmRow = { id: number; from_id: number; text: string; created_at: string; read_at: string | null };
const dmOut = (meId: number) => (r: DmRow) => ({ id: r.id, fromMe: r.from_id === meId, text: r.text, createdAt: r.created_at, readAt: r.read_at });

export function listDirect(db: Db, me: UserRow, otherId: number, opts: { after?: number; before?: number; limit?: number }) {
  const other = userById(db, otherId);
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  const pair = '((from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?))';
  const p = [me.id, other.id, other.id, me.id];
  let rows: DmRow[];
  if (opts.after !== undefined) rows = all<DmRow>(db, `SELECT * FROM direct_messages WHERE ${pair} AND id > ? ORDER BY id ASC LIMIT ?`, [...p, opts.after, limit]);
  else if (opts.before !== undefined) rows = all<DmRow>(db, `SELECT * FROM direct_messages WHERE ${pair} AND id < ? ORDER BY id DESC LIMIT ?`, [...p, opts.before, limit]).reverse();
  else rows = all<DmRow>(db, `SELECT * FROM direct_messages WHERE ${pair} ORDER BY id DESC LIMIT ?`, [...p, limit]).reverse();
  run(db, 'UPDATE direct_messages SET read_at = ? WHERE from_id = ? AND to_id = ? AND read_at IS NULL', [new Date().toISOString(), other.id, me.id]);
  let writable = true;
  try {
    canWrite(db, me, other);
  } catch {
    writable = false;
  }
  return {
    user: { id: other.id, username: other.username, role: roleOf(other), online: isOnline(other.last_seen_at), lastSeen: other.last_seen_at ?? null },
    canWrite: writable,
    messages: rows.map(dmOut(me.id)),
  };
}

export function sendDirect(db: Db, me: UserRow, otherId: number, text: string) {
  const other = userById(db, otherId);
  canWrite(db, me, other);
  if (!isStaff(other)) assertNotMuted(me);
  const recent = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM direct_messages WHERE from_id = ? AND created_at > ?', [me.id, iso(Date.now() - FLOOD_WINDOW_MS)])!.n;
  if (recent >= FLOOD_MAX * 2) throw new HttpError(429, 'Doucement ! Attends quelques secondes avant d’écrire à nouveau');
  const clean = applyFilter(db, cleanText(text, 2000));
  const alreadyUnread = get(db, 'SELECT 1 FROM direct_messages WHERE from_id = ? AND to_id = ? AND read_at IS NULL', [me.id, other.id]);
  const { lastId } = run(db, 'INSERT INTO direct_messages (from_id, to_id, text) VALUES (?, ?, ?)', [me.id, other.id, clean]);
  if (!alreadyUnread) notifyUser(db, other.id, { kind: 'dm', title: `💬 ${me.username}`, body: clean.slice(0, 140), link: `/dm/${me.id}` });
  return dmOut(me.id)(get<DmRow>(db, 'SELECT * FROM direct_messages WHERE id = ?', [lastId])!);
}

// ---------------------------------------------------------------- Amis

export function listFriends(db: Db, me: UserRow) {
  const friends = all<{ id: number; username: string; role: string; last_seen_at: string | null }>(
    db,
    `SELECT u.id, u.username, u.role, u.last_seen_at FROM friendships f
       JOIN users u ON u.id = CASE WHEN f.user_a = ? THEN f.user_b ELSE f.user_a END
      WHERE f.user_a = ? OR f.user_b = ? ORDER BY u.username COLLATE NOCASE`,
    [me.id, me.id, me.id],
  );
  type Req = { id: number; uid: number; username: string; created_at: string };
  const incoming = all<Req>(db, 'SELECT r.id, u.id AS uid, u.username, r.created_at FROM friend_requests r JOIN users u ON u.id = r.from_id WHERE r.to_id = ? ORDER BY r.id DESC', [me.id]);
  const outgoing = all<Req>(db, 'SELECT r.id, u.id AS uid, u.username, r.created_at FROM friend_requests r JOIN users u ON u.id = r.to_id WHERE r.from_id = ? ORDER BY r.id DESC', [me.id]);
  return {
    friends: friends
      .map((f) => ({ id: f.id, username: f.username, role: roleOf(f), online: isOnline(f.last_seen_at), lastSeen: f.last_seen_at }))
      .sort((a, b) => Number(b.online) - Number(a.online)),
    incoming: incoming.map((r) => ({ id: r.id, from: { id: r.uid, username: r.username }, createdAt: r.created_at })),
    outgoing: outgoing.map((r) => ({ id: r.id, to: { id: r.uid, username: r.username }, createdAt: r.created_at })),
  };
}

function befriend(db: Db, a: number, b: number) {
  run(db, 'INSERT OR IGNORE INTO friendships (user_a, user_b) VALUES (?, ?)', [Math.min(a, b), Math.max(a, b)]);
  run(db, 'DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', [a, b, b, a]);
}

export function sendFriendRequest(db: Db, me: UserRow, username: string) {
  const other = get<UserRow>(db, 'SELECT * FROM users WHERE username = ?', [username.trim()]);
  if (!other || other.suspended) throw notFound('Aucun joueur avec ce nom d’utilisateur');
  if (other.id === me.id) throw badRequest('Tu ne peux pas t’ajouter toi-même');
  if (isBlockedBetween(db, me.id, other.id)) throw forbidden('Impossible d’inviter ce joueur');
  if (areFriends(db, me.id, other.id)) throw badRequest(`Tu es déjà ami avec ${other.username}`);
  if (get(db, 'SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?', [other.id, me.id])) {
    tx(db, () => befriend(db, me.id, other.id));
    notifyUser(db, other.id, { kind: 'friend', title: '🤝 Nouvel ami', body: `${me.username} a accepté ta demande d’ami`, link: `/profil/${me.id}` });
    return { status: 'friends' as const, user: { id: other.id, username: other.username } };
  }
  if (get(db, 'SELECT 1 FROM friend_requests WHERE from_id = ? AND to_id = ?', [me.id, other.id])) throw badRequest('Demande déjà envoyée');
  const pending = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM friend_requests WHERE from_id = ?', [me.id])!.n;
  if (pending >= 50) throw badRequest('Trop de demandes en attente : annule-en quelques-unes');
  const { lastId } = run(db, 'INSERT INTO friend_requests (from_id, to_id) VALUES (?, ?)', [me.id, other.id]);
  notifyUser(db, other.id, { kind: 'friend', title: '👋 Demande d’ami', body: `${me.username} veut devenir ton ami`, link: '/potes' });
  return { status: 'sent' as const, request: { id: lastId, to: { id: other.id, username: other.username } } };
}

function requestFor(db: Db, id: number) {
  const r = get<{ id: number; from_id: number; to_id: number }>(db, 'SELECT * FROM friend_requests WHERE id = ?', [id]);
  if (!r) throw notFound('Demande introuvable (déjà traitée ?)');
  return r;
}

export function acceptFriendRequest(db: Db, me: UserRow, id: number) {
  const r = requestFor(db, id);
  if (r.to_id !== me.id) throw forbidden('Cette demande ne t’est pas adressée');
  tx(db, () => befriend(db, r.from_id, me.id));
  notifyUser(db, r.from_id, { kind: 'friend', title: '🤝 Nouvel ami', body: `${me.username} a accepté ta demande d’ami`, link: `/profil/${me.id}` });
  return listFriends(db, me);
}

export function declineFriendRequest(db: Db, me: UserRow, id: number) {
  const r = requestFor(db, id);
  if (r.to_id !== me.id) throw forbidden('Cette demande ne t’est pas adressée');
  run(db, 'DELETE FROM friend_requests WHERE id = ?', [id]);
  return listFriends(db, me);
}

export function cancelFriendRequest(db: Db, me: UserRow, id: number) {
  const r = requestFor(db, id);
  if (r.from_id !== me.id) throw forbidden('Tu ne peux annuler que tes propres demandes');
  run(db, 'DELETE FROM friend_requests WHERE id = ?', [id]);
  return listFriends(db, me);
}

export function removeFriend(db: Db, me: UserRow, otherId: number) {
  const r = run(db, 'DELETE FROM friendships WHERE user_a = ? AND user_b = ?', [Math.min(me.id, otherId), Math.max(me.id, otherId)]);
  if (!r.changes) throw notFound('Ce joueur n’est pas dans tes amis');
  return listFriends(db, me);
}

// ---------------------------------------------------------------- Annuaire et profils

export function directory(db: Db, me: UserRow, q: string, limit = 30) {
  const n = Math.min(Math.max(limit, 1), 100);
  const rows = all<{ id: number; username: string; role: string; last_seen_at: string | null }>(
    db,
    `SELECT id, username, role, last_seen_at FROM users
      WHERE id <> ? AND suspended = 0 AND username LIKE ?
        AND id NOT IN (SELECT blocker_id FROM user_blocks WHERE blocked_id = ?)
      ORDER BY COALESCE(last_seen_at > ?, 0) DESC, username COLLATE NOCASE LIMIT ?`,
    [me.id, `%${q.trim()}%`, me.id, iso(Date.now() - ONLINE_MS), n],
  );
  return {
    users: rows.map((u) => ({ id: u.id, username: u.username, role: roleOf(u), online: isOnline(u.last_seen_at), friend: friendStatus(db, me.id, u.id) })),
  };
}

export function userStats(db: Db, userId: number) {
  const members = all<{ id: number }>(db, 'SELECT id FROM league_members WHERE user_id = ?', [userId]).map((m) => m.id);
  const marks = members.map(() => '?').join(',');
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let points = 0;
  let titles = 0;
  let leagueMessages = 0;
  if (members.length) {
    const fx = all<{ home_member_id: number; home_score: number; away_score: number; home_points: number | null; away_points: number | null }>(
      db,
      `SELECT home_member_id, home_score, away_score, home_points, away_points FROM league_fixtures
        WHERE status = 'played' AND (home_member_id IN (${marks}) OR away_member_id IN (${marks}))`,
      [...members, ...members],
    );
    for (const f of fx) {
      const home = members.includes(f.home_member_id);
      const mine = (home ? f.home_score : f.away_score) ?? 0;
      const theirs = (home ? f.away_score : f.home_score) ?? 0;
      if (mine > theirs) wins++;
      else if (mine === theirs) draws++;
      else losses++;
      points += (home ? f.home_points : f.away_points) ?? 0;
    }
    titles = get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM season_archive WHERE champion_member_id IN (${marks})`, members)!.n;
    leagueMessages = get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM league_messages WHERE kind = 'chat' AND member_id IN (${marks})`, members)!.n;
  }
  const general = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM chat_messages WHERE user_id = ? AND deleted_at IS NULL', [userId])!.n;
  return { leagues: members.length, wins, draws, losses, points, titles, messages: general + leagueMessages };
}

export function userProfile(db: Db, me: UserRow, id: number) {
  const u = userById(db, id);
  if (u.id !== me.id && get(db, 'SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?', [u.id, me.id])) throw notFound('Joueur introuvable');
  const leagues = all<{ id: number; name: string }>(
    db,
    `SELECT l.id, l.name FROM leagues l
      WHERE l.id IN (SELECT league_id FROM league_members WHERE user_id = ?)
        AND l.id IN (SELECT league_id FROM league_members WHERE user_id = ?) ORDER BY l.name`,
    [u.id, me.id],
  );
  return {
    id: u.id,
    username: u.username,
    role: roleOf(u),
    createdAt: u.created_at,
    online: isOnline(u.last_seen_at),
    lastSeen: u.last_seen_at ?? null,
    friend: u.id === me.id ? ('none' as const) : friendStatus(db, me.id, u.id),
    blocked: !!get(db, 'SELECT 1 FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?', [me.id, u.id]),
    stats: userStats(db, u.id),
    leagues,
  };
}

export function blockUser(db: Db, me: UserRow, id: number) {
  const u = userById(db, id);
  if (u.id === me.id) throw badRequest('Tu ne peux pas te bloquer toi-même');
  if (isStaff(u)) throw badRequest('Tu ne peux pas bloquer un membre de la modération');
  tx(db, () => {
    run(db, 'INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id) VALUES (?, ?)', [me.id, u.id]);
    run(db, 'DELETE FROM friendships WHERE user_a = ? AND user_b = ?', [Math.min(me.id, u.id), Math.max(me.id, u.id)]);
    run(db, 'DELETE FROM friend_requests WHERE (from_id = ? AND to_id = ?) OR (from_id = ? AND to_id = ?)', [me.id, u.id, u.id, me.id]);
  });
  return { blocked: true };
}

export function unblockUser(db: Db, me: UserRow, id: number) {
  run(db, 'DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?', [me.id, id]);
  return { blocked: false };
}

export function listBlocked(db: Db, me: UserRow) {
  return { users: all(db, 'SELECT u.id, u.username FROM user_blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ? ORDER BY u.username', [me.id]) };
}

export function notificationSummary(db: Db, me: UserRow) {
  return {
    dmUnread: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM direct_messages WHERE to_id = ? AND read_at IS NULL', [me.id])!.n,
    friendRequests: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM friend_requests WHERE to_id = ?', [me.id])!.n,
    chatUnread: get<{ n: number }>(
      db,
      `SELECT COUNT(*) AS n FROM chat_messages WHERE room = 'general' AND id > ? AND user_id <> ? AND deleted_at IS NULL
         AND user_id NOT IN (SELECT blocked_id FROM user_blocks WHERE blocker_id = ?)`,
      [me.chat_read_id ?? 0, me.id, me.id],
    )!.n,
    reportsOpen: hasPerm(me, 'chat.reports') ? get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM chat_reports WHERE status = 'open'")!.n : 0,
  };
}
