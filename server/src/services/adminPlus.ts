// Console d'administration 1.0 : fiches complètes, rôles, joueurs (photos auto, reset), chat, statistiques, base de données.
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest, HttpError, notFound } from '../errors.ts';
import { seedDemoPlayers } from '../seed.ts';
import { userStats } from './community.ts';
import { ADMIN, journal, listJournal } from './journal.ts';
import { deletePhoto, photoUrl } from './photos.ts';
import { applySeason } from '../top14/sync.ts';
import { blockingLeagues, snapshot } from '../top14/season.ts';
import { priceOf } from '../top14/value.ts';
import { setSetting } from './adminConsole.ts';
import { effectivePermissions, explicitPermissions, mutedUntil, type Permission, PERMISSION_KEYS, type Role, roleOf } from './roles.ts';
import type { UserRow } from './users.ts';
import { plural } from '../text.ts';

const DAY = 86_400_000;
const ONLINE_MS = 2 * 60_000;
const isoAgo = (ms: number) => new Date(Date.now() - ms).toISOString();

// ---------------------------------------------------------------- Comptes

function loadUser(db: Db, id: number) {
  const u = get<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [id]);
  if (!u) throw notFound('Compte introuvable');
  return u;
}

export function userFull(db: Db, id: number) {
  const u = loadUser(db, id);
  const leagues = all(
    db,
    `SELECT l.id, l.name, l.status, m.id AS memberId, m.team_name AS team, m.budget_remaining AS budget, (l.owner_id = ?) AS owner,
            (SELECT COUNT(*) FROM league_rosters r WHERE r.member_id = m.id) AS roster
       FROM league_members m JOIN leagues l ON l.id = m.league_id WHERE m.user_id = ? ORDER BY m.joined_at`,
    [u.id, u.id],
  );
  return {
    user: {
      id: u.id,
      username: u.username,
      createdAt: u.created_at,
      lastSeen: u.last_seen_at ?? null,
      online: !!u.last_seen_at && u.last_seen_at > isoAgo(ONLINE_MS),
      role: roleOf(u),
      permissions: effectivePermissions(u),
      extraPermissions: explicitPermissions(u),
      suspended: !!u.suspended,
      suspendedReason: u.suspended_reason ?? null,
      mutedUntil: mutedUntil(u),
      mutedReason: mutedUntil(u) ? (u.muted_reason ?? null) : null,
      mustChangePassword: !!u.must_change_password,
      acceptedTermsAt: u.accepted_terms_at,
    },
    stats: userStats(db, u.id),
    leagues,
    social: {
      friends: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM friendships WHERE user_a = ? OR user_b = ?', [u.id, u.id])!.n,
      dmSent: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM direct_messages WHERE from_id = ?', [u.id])!.n,
      dmReceived: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM direct_messages WHERE to_id = ?', [u.id])!.n,
      blocks: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM user_blocks WHERE blocker_id = ?', [u.id])!.n,
      blockedBy: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM user_blocks WHERE blocked_id = ?', [u.id])!.n,
      reportsAgainst: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM chat_reports WHERE author_id = ?', [u.id])!.n,
      reportsMade: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM chat_reports WHERE reporter_id = ?', [u.id])!.n,
    },
    recentMessages: all(
      db,
      `SELECT * FROM (
         SELECT 'general' AS room, NULL AS league, c.id, c.text, c.created_at AS createdAt, c.deleted_at IS NOT NULL AS deleted
           FROM chat_messages c WHERE c.user_id = ?
         UNION ALL
         SELECT 'ligue' AS room, l.name AS league, lm.id, lm.body AS text, lm.created_at AS createdAt, 0 AS deleted
           FROM league_messages lm JOIN league_members m ON m.id = lm.member_id JOIN leagues l ON l.id = lm.league_id
          WHERE lm.kind = 'chat' AND m.user_id = ?
       ) ORDER BY createdAt DESC LIMIT 30`,
      [u.id, u.id],
    ),
    journal: listJournal(db, { userId: u.id, page: 1, pageSize: 40 }).rows,
  };
}

export function setRoleAndPermissions(db: Db, id: number, input: { role?: Role; permissions?: string[] }) {
  const u = loadUser(db, id);
  const sets: string[] = [];
  const params: (string | number)[] = [];
  if (input.role) {
    sets.push('role = ?');
    params.push(input.role);
  }
  if (input.permissions) {
    const bad = input.permissions.filter((p) => !PERMISSION_KEYS.includes(p as Permission));
    if (bad.length) throw badRequest(`Permission inconnue : ${bad.join(', ')}`);
    sets.push('permissions = ?');
    params.push(JSON.stringify([...new Set(input.permissions)]));
  }
  if (sets.length) run(db, `UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  const after = loadUser(db, id);
  return { id: u.id, username: u.username, role: roleOf(after), permissions: effectivePermissions(after), extraPermissions: explicitPermissions(after) };
}

export function logoutEverywhere(db: Db, id: number) {
  const u = loadUser(db, id);
  run(db, 'UPDATE users SET token_version = token_version + 1 WHERE id = ?', [id]);
  return { id: u.id, username: u.username, loggedOut: true };
}

// ---------------------------------------------------------------- Joueurs du Top 14

function playersInUse(db: Db, where: string, params: number[] = []) {
  return get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM league_rosters WHERE ${where}`, params)!.n;
}

/** Retire des joueurs des effectifs (manager remboursé), des enchères et des échanges en attente. */
function detachPlayers(db: Db, where: string, params: number[] = []) {
  const refunds = all<{ member_id: number; total: number }>(db, `SELECT member_id, SUM(price) AS total FROM league_rosters WHERE ${where} GROUP BY member_id`, params);
  for (const r of refunds) run(db, 'UPDATE league_members SET budget_remaining = budget_remaining + ? WHERE id = ?', [r.total, r.member_id]);
  run(db, `DELETE FROM league_rosters WHERE ${where}`, params);
  run(db, `DELETE FROM mercato_bids WHERE ${where}`, params);
  run(
    db,
    `UPDATE trade_offers SET status = 'cancelled' WHERE status = 'pending' AND id IN (SELECT trade_id FROM trade_offer_players WHERE ${where})`,
    params,
  );
  run(db, `DELETE FROM trade_offer_players WHERE ${where}`, params);
  return refunds.length;
}

export function deletePlayer(db: Db, id: number, force: boolean) {
  const p = get<{ id: number; first_name: string; last_name: string; photo_file: string | null }>(db, 'SELECT * FROM real_players WHERE id = ?', [id]);
  if (!p) throw notFound('Joueur introuvable');
  const used = playersInUse(db, 'player_id = ?', [id]);
  if (used && !force) {
    throw new HttpError(409, `${p.first_name} ${p.last_name} est dans ${plural(used, 'effectif')}. Coche « forcer » pour le retirer quand même (les managers sont remboursés).`);
  }
  if (p.photo_file) deletePhoto(db, id);
  tx(db, () => {
    detachPlayers(db, 'player_id = ?', [id]);
    run(db, 'DELETE FROM real_players WHERE id = ?', [id]);
  });
  return { deleted: true, id, name: `${p.first_name} ${p.last_name}`, rostersAffected: used };
}

function activeLeagues(db: Db) {
  return get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM leagues WHERE status IN ('mercato','season')")!.n;
}

function wipePlayers(db: Db) {
  for (const p of all<{ id: number }>(db, 'SELECT id FROM real_players WHERE photo_file IS NOT NULL')) {
    try {
      deletePhoto(db, p.id);
    } catch {
      // fichier déjà absent
    }
  }
  const count = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_players')!.n;
  tx(db, () => {
    detachPlayers(db, '1 = 1');
    run(db, 'DELETE FROM real_players');
    run(db, 'UPDATE real_matches SET stats_source = NULL');
  });
  return count;
}

export function removeAllPlayers(db: Db, force: boolean) {
  const leagues = activeLeagues(db);
  const rosters = playersInUse(db, '1 = 1');
  if ((leagues || rosters) && !force) {
    throw new HttpError(409, `${plural(leagues, 'ligue')} en cours et ${plural(rosters, 'joueur')} dans des effectifs. Coche « forcer » pour tout retirer (les managers sont remboursés).`);
  }
  setSetting(db, 'top14.paused', true);
  return { removed: wipePlayers(db), rostersCleared: rosters };
}

export function resetPlayers(db: Db, mode: 'top14' | 'demo' | 'availability' | 'prices', force: boolean) {
  if (mode === 'availability') {
    const r = run(db, 'UPDATE real_players SET unavailable = 0, active = 1');
    return { mode, updated: r.changes };
  }
  if (mode === 'prices') {
    // Vrais joueurs : cote calculée. Joueurs ajoutés à la main : 5 M€.
    let updated = 0;
    for (const p of all<{ id: number; price: number; skill: number | null }>(db, 'SELECT id, price, skill FROM real_players')) {
      const price = p.skill === null ? 5 : priceOf(p.skill);
      if (price !== p.price) updated += run(db, 'UPDATE real_players SET price = ? WHERE id = ?', [price, p.id]).changes;
    }
    return { mode, updated };
  }
  if (mode === 'top14') return reloadTop14(db, force);
  const leagues = activeLeagues(db);
  const rosters = playersInUse(db, '1 = 1');
  if ((leagues || rosters) && !force) {
    throw new HttpError(409, `${plural(leagues, 'ligue')} en cours et ${plural(rosters, 'joueur')} dans des effectifs. Coche « forcer » pour réinitialiser quand même.`);
  }
  setSetting(db, 'top14.paused', true);
  const removed = wipePlayers(db);
  const added = seedDemoPlayers(db);
  return { mode, removed, added };
}

/** Recharge les vrais effectifs, annule les corrections faites à la main et relance la mise à jour automatique. */
function reloadTop14(db: Db, force: boolean) {
  const blocked = blockingLeagues(db);
  if (blocked && !force) {
    throw new HttpError(409, `${plural(blocked, 'ligue')} en pleine saison avec des joueurs fictifs. Coche « forcer » pour les remplacer quand même (les managers sont remboursés, leurs effectifs sont vidés).`);
  }
  setSetting(db, 'top14.paused', null);
  if (blocked) wipePlayers(db);
  run(db, "UPDATE real_players SET edited = 0, unavailable = 0 WHERE source = 'wikipedia'");
  const data = snapshot();
  const r = applySeason(db, { players: data.players, matches: get(db, 'SELECT 1 FROM real_matches LIMIT 1') ? [] : data.matches }, [...new Set(data.players.map((p) => p.club))]);
  return { mode: 'top14' as const, removed: r.squads?.demoRemoved ?? 0, added: r.squads?.added ?? 0, updated: r.squads?.updated ?? 0 };
}

// ---------------------------------------------------------------- Chat (vue admin)

export function adminChatMessages(db: Db, opts: { room: 'all' | 'general' | 'ligues'; q?: string; userId?: number; page: number; pageSize: number }) {
  const parts: string[] = [];
  const params: (string | number)[] = [];
  const filt = (textCol: string, userCol: string) => {
    const c: string[] = [];
    if (opts.q) {
      c.push(`(${textCol} LIKE ? OR u.username LIKE ?)`);
      params.push(`%${opts.q}%`, `%${opts.q}%`);
    }
    if (opts.userId) {
      c.push(`${userCol} = ?`);
      params.push(opts.userId);
    }
    return c.length ? ` AND ${c.join(' AND ')}` : '';
  };
  if (opts.room !== 'ligues') {
    parts.push(`SELECT 'general' AS room, c.id, NULL AS leagueId, 'Salon général' AS place, u.id AS userId, u.username, u.role,
                       c.text, c.created_at AS createdAt, c.edited_at AS editedAt, c.deleted_at AS deletedAt, c.deleted_by AS deletedBy,
                       (SELECT COUNT(*) FROM chat_reports r WHERE r.message_id = c.id) AS reports
                  FROM chat_messages c JOIN users u ON u.id = c.user_id WHERE 1 = 1${filt('c.text', 'u.id')}`);
  }
  if (opts.room !== 'general') {
    parts.push(`SELECT 'ligue' AS room, lm.id, lm.league_id AS leagueId, l.name AS place, u.id AS userId, COALESCE(u.username, m.team_name) AS username,
                       COALESCE(u.role, 'membre') AS role, lm.body AS text, lm.created_at AS createdAt, NULL AS editedAt, NULL AS deletedAt, NULL AS deletedBy, 0 AS reports
                  FROM league_messages lm JOIN leagues l ON l.id = lm.league_id
                  LEFT JOIN league_members m ON m.id = lm.member_id LEFT JOIN users u ON u.id = m.user_id
                 WHERE lm.kind = 'chat'${filt('lm.body', 'u.id')}`);
  }
  const union = parts.join(' UNION ALL ');
  const total = get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM (${union})`, params)!.n;
  const rows = all(db, `SELECT * FROM (${union}) ORDER BY createdAt DESC LIMIT ? OFFSET ?`, [...params, opts.pageSize, (opts.page - 1) * opts.pageSize]);
  return { total, page: opts.page, pageSize: opts.pageSize, rows };
}

// ---------------------------------------------------------------- Statistiques

function lastDays(n: number) {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(new Date(Date.now() - i * DAY).toISOString().slice(0, 10));
  return out;
}

function perDay(db: Db, sql: string, days: string[]) {
  const map = new Map(all<{ day: string; n: number }>(db, sql, [days[0]]).map((r) => [r.day, r.n]));
  return days.map((day) => ({ day, n: map.get(day) ?? 0 }));
}

export function serverStats(db: Db) {
  const days = lastDays(30);
  const count = (sql: string, p: (string | number)[] = []) => get<{ n: number }>(db, sql, p)!.n;
  const general = perDay(db, "SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM chat_messages WHERE substr(created_at,1,10) >= ? GROUP BY day", days);
  const leagueMsgs = perDay(db, "SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM league_messages WHERE kind = 'chat' AND substr(created_at,1,10) >= ? GROUP BY day", days);
  return {
    accounts: count('SELECT COUNT(*) AS n FROM users'),
    suspended: count('SELECT COUNT(*) AS n FROM users WHERE suspended = 1'),
    muted: count('SELECT COUNT(*) AS n FROM users WHERE muted_until > ?', [new Date().toISOString()]),
    staff: count("SELECT COUNT(*) AS n FROM users WHERE role <> 'membre'"),
    online: count('SELECT COUNT(*) AS n FROM users WHERE last_seen_at > ?', [isoAgo(ONLINE_MS)]),
    active24h: count('SELECT COUNT(*) AS n FROM users WHERE last_seen_at > ?', [isoAgo(DAY)]),
    active7d: count('SELECT COUNT(*) AS n FROM users WHERE last_seen_at > ?', [isoAgo(7 * DAY)]),
    leagues: count('SELECT COUNT(*) AS n FROM leagues'),
    leaguesActive: count("SELECT COUNT(*) AS n FROM leagues WHERE status IN ('mercato','season')"),
    bids: count('SELECT COUNT(*) AS n FROM mercato_bids'),
    bidsPending: count("SELECT COUNT(*) AS n FROM mercato_bids WHERE status = 'pending'"),
    players: count('SELECT COUNT(*) AS n FROM real_players'),
    playersWithPhoto: count('SELECT COUNT(*) AS n FROM real_players WHERE photo_file IS NOT NULL'),
    generalMessages: count('SELECT COUNT(*) AS n FROM chat_messages WHERE deleted_at IS NULL'),
    leagueMessages: count("SELECT COUNT(*) AS n FROM league_messages WHERE kind = 'chat'"),
    directMessages: count('SELECT COUNT(*) AS n FROM direct_messages'),
    friendships: count('SELECT COUNT(*) AS n FROM friendships'),
    reportsOpen: count("SELECT COUNT(*) AS n FROM chat_reports WHERE status = 'open'"),
    signupsPerDay: perDay(db, 'SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM users WHERE substr(created_at,1,10) >= ? GROUP BY day', days),
    messagesPerDay: days.map((day, i) => ({ day, n: general[i].n + leagueMsgs[i].n, general: general[i].n, leagues: leagueMsgs[i].n })),
    loginsPerDay: perDay(db, "SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM audit_log WHERE action = 'Connexion' AND substr(created_at,1,10) >= ? GROUP BY day", days),
    topChatters: all(
      db,
      `SELECT u.id, u.username, COUNT(*) AS n FROM chat_messages c JOIN users u ON u.id = c.user_id
        WHERE c.created_at > ? AND c.deleted_at IS NULL GROUP BY u.id ORDER BY n DESC LIMIT 5`,
      [isoAgo(7 * DAY)],
    ),
  };
}

// ---------------------------------------------------------------- Base de données (lecture seule)

/** Colonnes jamais renvoyées (secrets) ou masquées (vie privée). */
const HIDDEN: Record<string, string[]> = {
  users: ['password_hash', 'token_version'],
  mcp_grants: ['key_print', 'access_hash', 'refresh_hash', 'previous_refresh'],
};
const MASKED: Record<string, string[]> = {
  direct_messages: ['text'],
};

export function dbTables(db: Db) {
  const tables = all<{ name: string }>(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
  return {
    tables: tables.map((t) => ({
      name: t.name,
      rows: get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM "${t.name}"`)!.n,
      columns: all<{ name: string; type: string }>(db, `PRAGMA table_info("${t.name}")`)
        .filter((c) => !(HIDDEN[t.name] ?? []).includes(c.name))
        .map((c) => ({ name: c.name, type: c.type })),
    })),
  };
}

export function dbRows(db: Db, table: string, opts: { q?: string; page: number; pageSize: number; sort?: string; dir: 'asc' | 'desc' }) {
  const known = all<{ name: string }>(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").map((t) => t.name);
  if (!known.includes(table)) throw notFound('Table inconnue');
  const cols = all<{ name: string; pk: number }>(db, `PRAGMA table_info("${table}")`);
  const visible = cols.map((c) => c.name).filter((c) => !(HIDDEN[table] ?? []).includes(c));
  const masked = MASKED[table] ?? [];
  const where: string[] = [];
  const params: string[] = [];
  if (opts.q) {
    const searchable = visible.filter((c) => !masked.includes(c));
    where.push(`(${searchable.map((c) => `CAST("${c}" AS TEXT) LIKE ?`).join(' OR ')})`);
    for (let i = 0; i < searchable.length; i++) params.push(`%${opts.q}%`);
  }
  const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sortCol = opts.sort && visible.includes(opts.sort) ? `"${opts.sort}"` : 'rowid';
  const total = get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM "${table}" ${w}`, params)!.n;
  const rows = all<Record<string, unknown>>(
    db,
    `SELECT ${visible.map((c) => `"${c}"`).join(', ')} FROM "${table}" ${w} ORDER BY ${sortCol} ${opts.dir === 'asc' ? 'ASC' : 'DESC'} LIMIT ? OFFSET ?`,
    [...params, opts.pageSize, (opts.page - 1) * opts.pageSize],
  ).map((r) => {
    for (const m of masked) if (m in r) r[m] = '🔒 privé';
    if (table === 'real_players' && typeof r.photo_file === 'string') r.photo_url = photoUrl(r.photo_file);
    return r;
  });
  return { table, columns: visible, total, page: opts.page, pageSize: opts.pageSize, rows };
}
