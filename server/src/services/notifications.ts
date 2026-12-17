// Notifications privées (table user_notifications) : un message pour UN utilisateur,
// affiché dans le centre de notifications de l'appli.
import { type Db, get, run } from '../db.ts';

export interface NotificationInput {
  /** Ligue concernée (facultatif). */
  leagueId?: number | null;
  /** Type de notification : 'wishlist_free', 'trade_offer', 'trade_accepted', 'trade_refused'… */
  kind: string;
  title: string;
  body?: string;
  /** Route de l'appli à ouvrir (ex. '/league/3?tab=mercato'). */
  link?: string | null;
}

/** Ajoute une notification privée pour un utilisateur. Renvoie son id. */
export function notifyUser(db: Db, userId: number, n: NotificationInput): number {
  return run(
    db,
    'INSERT INTO user_notifications (user_id, league_id, kind, title, body, link) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, n.leagueId ?? null, n.kind, n.title.slice(0, 200), (n.body ?? '').slice(0, 1000), n.link ?? null],
  ).lastId;
}

/** Notifie le manager d'une équipe (rien si son compte a été supprimé). */
export function notifyMember(db: Db, memberId: number, n: NotificationInput): void {
  const m = get<{ user_id: number | null; league_id: number }>(db, 'SELECT user_id, league_id FROM league_members WHERE id = ?', [memberId]);
  if (m?.user_id) notifyUser(db, m.user_id, { ...n, leagueId: n.leagueId ?? m.league_id });
}
