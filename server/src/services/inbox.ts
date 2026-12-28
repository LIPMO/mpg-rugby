// Centre de notifications dans l'appli (boîte de réception de chaque compte) + notifications
// automatiques « résultat de ta journée » et « résultat du mercato ».
// La table user_notifications et notifyUser() viennent de services/notifications.ts.
import { all, type Db, get, run } from '../db.ts';
import { notFound } from '../errors.ts';
import { notifyUser } from './notifications.ts';
import { plural } from '../text.ts';

export interface InboxItem {
  id: number;
  league_id: number | null;
  league_name: string | null;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  created_at: string;
  read_at: string | null;
}

export function unreadCount(db: Db, userId: number): number {
  return get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM user_notifications WHERE user_id = ? AND read_at IS NULL', [userId])!.n;
}

/** Notifications de l'utilisateur, les plus récentes d'abord (pagination par `before` = id). */
export function listInbox(db: Db, userId: number, opts: { limit?: number; before?: number; unreadOnly?: boolean } = {}) {
  const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
  const items = all<InboxItem>(
    db,
    `SELECT n.id, n.league_id, l.name AS league_name, n.kind, n.title, n.body, n.link, n.created_at, n.read_at
       FROM user_notifications n LEFT JOIN leagues l ON l.id = n.league_id
      WHERE n.user_id = ? AND n.id < ? ${opts.unreadOnly ? 'AND n.read_at IS NULL' : ''}
      ORDER BY n.id DESC LIMIT ?`,
    [userId, opts.before ?? Number.MAX_SAFE_INTEGER, limit + 1],
  );
  const hasMore = items.length > limit;
  return { items: items.slice(0, limit), unread: unreadCount(db, userId), hasMore };
}

export function markRead(db: Db, userId: number, notificationId: number) {
  const n = get<{ id: number }>(db, 'SELECT id FROM user_notifications WHERE id = ? AND user_id = ?', [notificationId, userId]);
  if (!n) throw notFound('Notification introuvable');
  run(db, "UPDATE user_notifications SET read_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND read_at IS NULL", [notificationId]);
  return { ok: true, unread: unreadCount(db, userId) };
}

export function markAllRead(db: Db, userId: number) {
  const r = run(db, "UPDATE user_notifications SET read_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE user_id = ? AND read_at IS NULL", [userId]);
  return { ok: true, marked: r.changes, unread: 0 };
}

/**
 * Crée la notification, ou met à jour celle déjà envoyée pour le même lien (ex. journée recalculée
 * après une correction de notes) : pas de doublon, et elle redevient non lue.
 */
export function upsertNotification(db: Db, userId: number, n: { leagueId?: number | null; kind: string; title: string; body?: string; link: string }) {
  const existing = get<{ id: number }>(
    db,
    'SELECT id FROM user_notifications WHERE user_id = ? AND league_id IS ? AND kind = ? AND link = ?',
    [userId, n.leagueId ?? null, n.kind, n.link],
  );
  if (existing) {
    run(db, 'UPDATE user_notifications SET title = ?, body = ?, read_at = NULL WHERE id = ?', [n.title, n.body ?? null, existing.id]);
  } else {
    notifyUser(db, userId, n);
  }
}

/** Après la clôture d'une journée : chaque manager reçoit le résultat de SON match. */
export function notifyGameweekResults(db: Db, leagueId: number, gameweek: number) {
  const rows = all<{
    id: number; home_member_id: number | null; away_member_id: number | null; home_score: number | null; away_score: number | null;
    home_user: number | null; away_user: number | null; home_team: string | null; away_team: string | null;
  }>(
    db,
    `SELECT f.id, f.home_member_id, f.away_member_id, f.home_score, f.away_score,
            h.user_id AS home_user, a.user_id AS away_user, h.team_name AS home_team, a.team_name AS away_team
       FROM league_fixtures f
       LEFT JOIN league_members h ON h.id = f.home_member_id
       LEFT JOIN league_members a ON a.id = f.away_member_id
      WHERE f.league_id = ? AND f.gameweek = ? AND f.status = 'played'`,
    [leagueId, gameweek],
  );
  for (const f of rows) {
    for (const side of ['home', 'away'] as const) {
      const userId = side === 'home' ? f.home_user : f.away_user;
      if (!userId) continue;
      const mine = (side === 'home' ? f.home_score : f.away_score) ?? 0;
      const theirs = (side === 'home' ? f.away_score : f.home_score) ?? 0;
      const opponent = (side === 'home' ? f.away_team : f.home_team) ?? 'Équipe supprimée';
      const verdict = mine > theirs ? '🏆 Victoire' : mine < theirs ? '😤 Défaite' : '🤝 Match nul';
      upsertNotification(db, userId, {
        leagueId,
        kind: 'gameweek_result',
        title: `J${gameweek} : ${verdict} ${mine}–${theirs}`,
        body: `Contre ${opponent}. Va voir la feuille de match !`,
        link: `/match/${leagueId}/${f.id}`,
      });
    }
  }
}

/** Après la résolution d'un tour de mercato : chaque manager qui avait enchéri reçoit son bilan. */
export function notifyMercatoResults(db: Db, leagueId: number, round: number) {
  const bids = all<{ user_id: number | null; status: string; first_name: string; last_name: string; amount: number }>(
    db,
    `SELECT m.user_id, b.status, p.first_name, p.last_name, b.amount
       FROM mercato_bids b JOIN league_members m ON m.id = b.member_id JOIN real_players p ON p.id = b.player_id
      WHERE b.league_id = ? AND b.round = ? AND b.status IN ('won','lost')
      ORDER BY b.amount DESC`,
    [leagueId, round],
  );
  const byUser = new Map<number, { won: string[]; lost: string[] }>();
  for (const b of bids) {
    if (!b.user_id) continue;
    const entry = byUser.get(b.user_id) ?? { won: [], lost: [] };
    (b.status === 'won' ? entry.won : entry.lost).push(`${b.first_name} ${b.last_name} (${b.amount})`);
    byUser.set(b.user_id, entry);
  }
  for (const [userId, { won, lost }] of byUser) {
    const parts = [won.length ? plural(won.length, 'enchère gagnée', 'enchères gagnées') : null, lost.length ? plural(lost.length, 'perdue') : null].filter(Boolean);
    const body = [won.length ? `✅ Gagné : ${won.join(', ')}` : null, lost.length ? `❌ Perdu : ${lost.join(', ')}` : null].filter(Boolean).join('\n');
    upsertNotification(db, userId, {
      leagueId,
      kind: 'mercato_result',
      title: `🔨 Mercato tour ${round} : ${parts.join(', ')}`,
      body,
      link: `/league/${leagueId}?tab=mercato&round=${round}`,
    });
  }
}
