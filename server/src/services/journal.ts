import { all, type Db, get, run } from '../db.ts';

export const JOURNAL_TYPES = {
  compte: 'Comptes',
  connexion: 'Connexions',
  admin: 'Actions admin',
  moderation: 'Modération',
  chat: 'Chat',
  ligue: 'Ligues',
  mercato: 'Mercato',
  journee: 'Journées',
  joueurs: 'Joueurs du Top 14',
  maj: 'Mises à jour',
  systeme: 'Système',
  erreur: 'Erreurs de l’appli',
} as const;
export type JournalType = keyof typeof JOURNAL_TYPES;

export interface JournalActor {
  type: 'admin' | 'modo' | 'user' | 'system';
  id?: number | null;
  name?: string | null;
}

export interface JournalEntry {
  type: JournalType;
  actor: JournalActor;
  action: string;
  target?: string | null;
  details?: unknown;
  ip?: string | null;
}

export function journal(db: Db, e: JournalEntry) {
  const d = e.details === undefined || e.details === null ? null : typeof e.details === 'string' ? e.details : JSON.stringify(e.details);
  try {
    run(
      db,
      'INSERT INTO audit_log (type, actor_type, actor_id, actor_name, action, target, details, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [e.type, e.actor.type, e.actor.id ?? null, e.actor.name ?? null, e.action.slice(0, 200), e.target?.slice(0, 300) ?? null, d ? d.slice(0, 2000) : null, e.ip ?? null],
    );
  } catch {
    // le journal ne doit jamais faire échouer une action
  }
}

/** Durées de conservation annoncées dans la politique de confidentialité. */
export function purgeOldRecords(db: Db) {
  run(db, "UPDATE audit_log SET ip = NULL WHERE ip IS NOT NULL AND created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-90 days')");
  run(db, "DELETE FROM audit_log WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-365 days')");
  run(db, "DELETE FROM chat_messages WHERE deleted_at IS NOT NULL AND deleted_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-365 days')");
  run(db, "DELETE FROM chat_reports WHERE status <> 'open' AND created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-365 days')");
  run(db, "DELETE FROM user_notifications WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-180 days')");
}

export const SYSTEM: JournalActor = { type: 'system', name: 'Serveur' };
export const ADMIN: JournalActor = { type: 'admin', name: 'Admin' };

export function listJournal(db: Db, opts: { type?: string; q?: string; actorId?: number; userId?: number; page: number; pageSize: number }) {
  const cond: string[] = [];
  const params: (string | number)[] = [];
  if (opts.type && opts.type in JOURNAL_TYPES) {
    cond.push('type = ?');
    params.push(opts.type);
  }
  if (opts.actorId) {
    cond.push('actor_id = ?');
    params.push(opts.actorId);
  }
  if (opts.userId) {
    cond.push("(actor_id = ? OR target LIKE ?)");
    params.push(opts.userId, `%#${opts.userId})%`);
  }
  if (opts.q) {
    cond.push('(action LIKE ? OR target LIKE ? OR details LIKE ? OR actor_name LIKE ?)');
    const like = `%${opts.q}%`;
    params.push(like, like, like, like);
  }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const total = get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM audit_log ${where}`, params)!.n;
  const rows = all(db, `SELECT * FROM audit_log ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [
    ...params, opts.pageSize, (opts.page - 1) * opts.pageSize,
  ]);
  return { total, page: opts.page, pageSize: opts.pageSize, types: JOURNAL_TYPES, rows };
}

/** Étiquette lisible d'un compte dans le journal : « pseudo (#id) ». */
export const userLabel = (u: { id: number; username: string }) => `${u.username} (#${u.id})`;
