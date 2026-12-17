// Historique des transferts de la ligue (enchères gagnées, libérations, échanges)
// + alerte « liste de souhaits » quand un joueur redevient libre.
// Ce module ne dépend que de db/notifications : mercato.ts peut l'importer sans cycle.
import { all, type Db, get, run } from '../db.ts';
import { notifyUser } from './notifications.ts';

export type TransferKind = 'auction' | 'release' | 'trade';

export function logTransfer(
  db: Db,
  t: { leagueId: number; kind: TransferKind; playerId?: number | null; fromMemberId?: number | null; toMemberId?: number | null; amount?: number | null; tradeId?: number | null },
) {
  run(
    db,
    `INSERT INTO transfer_log (league_id, kind, player_id, from_member_id, to_member_id, amount, trade_id)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [t.leagueId, t.kind, t.playerId ?? null, t.fromMemberId ?? null, t.toMemberId ?? null, t.amount ?? null, t.tradeId ?? null],
  );
}

/**
 * À appeler quand un joueur redevient libre dans une ligue : historique + notification privée
 * aux managers qui l'ont dans leur liste de souhaits (sauf celui qui vient de le libérer).
 */
export function onPlayerReleased(db: Db, leagueId: number, playerId: number, fromMemberId: number, refund: number) {
  logTransfer(db, { leagueId, kind: 'release', playerId, fromMemberId, amount: refund });
  const p = get<{ first_name: string; last_name: string; club: string }>(db, 'SELECT first_name, last_name, club FROM real_players WHERE id = ?', [playerId]);
  if (!p) return;
  const fans = all<{ user_id: number }>(
    db,
    `SELECT m.user_id FROM mercato_wishlist w JOIN league_members m ON m.id = w.member_id
      WHERE m.league_id = ? AND w.player_id = ? AND m.id <> ? AND m.user_id IS NOT NULL`,
    [leagueId, playerId, fromMemberId],
  );
  for (const f of fans) {
    notifyUser(db, f.user_id, {
      leagueId,
      kind: 'wishlist_free',
      title: `⭐ ${p.first_name} ${p.last_name} est libre !`,
      body: `Un joueur de ta liste de souhaits (${p.club}) vient d'être libéré. Fonce au mercato avant les autres !`,
      link: `/player/${leagueId}/${playerId}`,
    });
  }
}

export interface TransferEntry {
  id: number;
  kind: TransferKind;
  player_id: number | null;
  first_name: string | null;
  last_name: string | null;
  club: string | null;
  position: string | null;
  from_member_id: number | null;
  from_team: string | null;
  to_member_id: number | null;
  to_team: string | null;
  amount: number | null;
  trade_id: number | null;
  created_at: string;
}

export function listTransfers(db: Db, leagueId: number, f: { kind?: TransferKind; memberId?: number; limit?: number; beforeId?: number }) {
  const where = ['t.league_id = ?'];
  const params: (string | number)[] = [leagueId];
  if (f.kind) {
    where.push('t.kind = ?');
    params.push(f.kind);
  }
  if (f.memberId) {
    where.push('(t.from_member_id = ? OR t.to_member_id = ?)');
    params.push(f.memberId, f.memberId);
  }
  if (f.beforeId) {
    where.push('t.id < ?');
    params.push(f.beforeId);
  }
  params.push(Math.min(f.limit ?? 100, 300));
  return all<TransferEntry>(
    db,
    `SELECT t.id, t.kind, t.player_id, p.first_name, p.last_name, p.club, p.position,
            t.from_member_id, mf.team_name AS from_team, t.to_member_id, mt.team_name AS to_team,
            t.amount, t.trade_id, t.created_at
       FROM transfer_log t
       LEFT JOIN real_players p ON p.id = t.player_id
       LEFT JOIN league_members mf ON mf.id = t.from_member_id
       LEFT JOIN league_members mt ON mt.id = t.to_member_id
      WHERE ${where.join(' AND ')}
      ORDER BY t.id DESC LIMIT ?`,
    params,
  );
}
