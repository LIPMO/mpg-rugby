// « Le Comptoir » : le chat de la ligue et son fil d'actu automatique.
import { all, type Db, get, run } from '../db.ts';
export { postSystem } from './feed.ts';
import { badRequest } from '../errors.ts';
import { requireMembership } from './leagues.ts';

export interface MessageRow {
  id: number;
  kind: 'chat' | 'system';
  body: string;
  created_at: string;
  member_id: number | null;
  team_name: string | null;
  username: string | null;
  mine: number;
}

/** Les 60 derniers messages (ou ceux après afterId, pour le rafraîchissement). */
export function listMessages(db: Db, userId: number, leagueId: number, afterId?: number) {
  const { member } = requireMembership(db, userId, leagueId);
  const rows = all<MessageRow>(
    db,
    `SELECT msg.id, msg.kind, msg.body, msg.created_at, msg.member_id,
            m.team_name, u.username, (msg.member_id = ?) AS mine
       FROM league_messages msg
       LEFT JOIN league_members m ON m.id = msg.member_id
       LEFT JOIN users u ON u.id = m.user_id
      WHERE msg.league_id = ? AND msg.id > ?
      ORDER BY msg.id DESC LIMIT 60`,
    [member.id, leagueId, afterId ?? 0],
  );
  return rows.reverse().map((r) => ({ ...r, mine: !!r.mine }));
}

const lastPost = new Map<number, number>();

export function postMessage(db: Db, userId: number, leagueId: number, text: string) {
  const { member } = requireMembership(db, userId, leagueId);
  const body = text.trim().replace(/\n{3,}/g, '\n\n');
  if (!body) throw badRequest('Message vide');
  if (body.length > 500) throw badRequest('Message trop long (500 caractères max)');
  const now = Date.now();
  if ((lastPost.get(member.id) ?? 0) > now - 1500) throw badRequest('Doucement au comptoir ! Attends une seconde.');
  lastPost.set(member.id, now);
  const { lastId } = run(db, "INSERT INTO league_messages (league_id, member_id, kind, body) VALUES (?, ?, 'chat', ?)", [leagueId, member.id, body]);
  const row = get<{ id: number; kind: 'chat'; body: string; created_at: string }>(db, 'SELECT id, kind, body, created_at FROM league_messages WHERE id = ?', [lastId])!;
  const username = get<{ username: string }>(db, 'SELECT username FROM users WHERE id = ?', [userId])?.username ?? null;
  return { ...row, member_id: member.id, team_name: member.team_name, username, mine: true };
}
