// Console d'administration v0.4 : tableau de bord, comptes, ligues, joueurs, stats, sauvegardes,
// santé du serveur, annonce globale, mode maintenance et journal d'audit.
// Les outils historiques (import CSV, reset mot de passe…) restent dans services/admin.ts.
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { config } from '../config.ts';
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { POSITIONS, type Position } from '../rules/constants.ts';
import { parseCsv, toPosition } from './admin.ts';
import { postSystem } from './feed.ts';
import { ADMIN, journal } from './journal.ts';
import { nextOpenGameweek, nowIso } from './leagues.ts';
import { plural } from '../text.ts';

const DAY = 86_400_000;

// ---------------------------------------------------------------- Réglages (annonce, maintenance)

export function getSetting<T>(db: Db, key: string): T | null {
  const row = get<{ value: string }>(db, 'SELECT value FROM admin_settings WHERE key = ?', [key]);
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}

export function setSetting(db: Db, key: string, value: unknown) {
  if (value === null) {
    run(db, 'DELETE FROM admin_settings WHERE key = ?', [key]);
    return;
  }
  run(
    db,
    `INSERT INTO admin_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, JSON.stringify(value), nowIso()],
  );
}

export interface Announcement {
  message: string;
  level: 'info' | 'alerte';
  endsAt: string | null;
  updatedAt: string;
}
export interface Maintenance {
  active: boolean;
  message: string;
  since: string | null;
}

export const DEFAULT_MAINTENANCE_MESSAGE = 'Le serveur est en maintenance, reviens dans quelques minutes 🛠️';

/** Annonce en cours (null si aucune ou si sa date de fin est passée). */
export function activeAnnouncement(db: Db): Announcement | null {
  const a = getSetting<Announcement>(db, 'announcement');
  if (!a?.message) return null;
  if (a.endsAt && new Date(a.endsAt).getTime() <= Date.now()) return null;
  return a;
}

export function getMaintenance(db: Db): Maintenance {
  return getSetting<Maintenance>(db, 'maintenance') ?? { active: false, message: DEFAULT_MAINTENANCE_MESSAGE, since: null };
}

export function setMaintenance(db: Db, active: boolean, message?: string) {
  const prev = getMaintenance(db);
  const m: Maintenance = {
    active,
    message: message?.trim() || prev.message || DEFAULT_MAINTENANCE_MESSAGE,
    since: active ? (prev.active && prev.since ? prev.since : nowIso()) : null,
  };
  setSetting(db, 'maintenance', m);
  return m;
}

export function setAnnouncement(db: Db, a: { message: string; level: 'info' | 'alerte'; endsAt?: string | null } | null) {
  if (!a) {
    setSetting(db, 'announcement', null);
    return null;
  }
  let endsAt: string | null = null;
  if (a.endsAt) {
    const d = new Date(a.endsAt);
    if (Number.isNaN(d.getTime())) throw badRequest('Date de fin invalide');
    endsAt = d.toISOString();
  }
  const value: Announcement = { message: a.message.trim(), level: a.level, endsAt, updatedAt: nowIso() };
  setSetting(db, 'announcement', value);
  return value;
}

/** Ce que l'appli affiche en haut de l'accueil (route publique). */
export function publicAnnouncement(db: Db) {
  const m = getMaintenance(db);
  return {
    announcement: activeAnnouncement(db),
    maintenance: m.active ? { message: m.message, since: m.since } : null,
  };
}

// ---------------------------------------------------------------- Journal d'audit

export function audit(db: Db, action: string, target: string | null, details: unknown, ip: string | null) {
  const d = details === undefined || details === null ? null : typeof details === 'string' ? details : JSON.stringify(details);
  run(db, 'INSERT INTO admin_audit (action, target, details, ip) VALUES (?, ?, ?, ?)', [action, target, d ? d.slice(0, 2000) : null, ip]);
  journal(db, { type: 'admin', actor: ADMIN, action, target, details: d, ip });
}

export function listAudit(db: Db, opts: { page: number; pageSize: number; q?: string }) {
  const where = opts.q ? 'WHERE action LIKE ? OR target LIKE ? OR details LIKE ?' : '';
  const params = opts.q ? [`%${opts.q}%`, `%${opts.q}%`, `%${opts.q}%`] : [];
  const total = get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM admin_audit ${where}`, params)!.n;
  const rows = all(db, `SELECT * FROM admin_audit ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, [
    ...params, opts.pageSize, (opts.page - 1) * opts.pageSize,
  ]);
  return { total, page: opts.page, pageSize: opts.pageSize, rows };
}

// ---------------------------------------------------------------- Tableau de bord

function lastDays(n: number): string[] {
  const out: string[] = [];
  const today = new Date();
  for (let i = n - 1; i >= 0; i--) out.push(new Date(today.getTime() - i * DAY).toISOString().slice(0, 10));
  return out;
}

function series(db: Db, sql: string, days: string[]) {
  const rows = all<{ day: string; n: number }>(db, sql, [days[0]]);
  const map = new Map(rows.map((r) => [r.day, r.n]));
  return days.map((day) => ({ day, n: map.get(day) ?? 0 }));
}

export function dashboard(db: Db) {
  const n = (sql: string, params: (string | number)[] = []) => get<{ n: number }>(db, sql, params)!.n;
  const since7 = new Date(Date.now() - 7 * DAY).toISOString();
  const days = lastDays(30);
  const current = nextOpenGameweek(db);
  const lastClosed = get<{ number: number; label: string; closed_at: string }>(
    db, 'SELECT number, label, closed_at FROM gameweeks WHERE closed_at IS NOT NULL ORDER BY closed_at DESC LIMIT 1',
  );
  return {
    users: n('SELECT COUNT(*) AS n FROM users'),
    suspended: n('SELECT COUNT(*) AS n FROM users WHERE suspended = 1'),
    newUsers7d: n('SELECT COUNT(*) AS n FROM users WHERE created_at >= ?', [since7]),
    leagues: n('SELECT COUNT(*) AS n FROM leagues'),
    leaguesByStatus: Object.fromEntries(
      all<{ status: string; n: number }>(db, 'SELECT status, COUNT(*) AS n FROM leagues GROUP BY status').map((r) => [r.status, r.n]),
    ),
    // Actif = a utilisé l'appli (vu par l'API), écrit au Comptoir ou modifié une compo ces 7 derniers jours.
    activeManagers7d: n(
      `SELECT COUNT(*) AS n FROM users u WHERE u.last_seen_at >= ?
          OR EXISTS (SELECT 1 FROM league_members m JOIN weekly_lineups w ON w.member_id = m.id WHERE m.user_id = u.id AND w.updated_at >= ?)
          OR EXISTS (SELECT 1 FROM league_members m JOIN league_messages lm ON lm.member_id = m.id WHERE m.user_id = u.id AND lm.kind = 'chat' AND lm.created_at >= ?)`,
      [since7, since7, since7],
    ),
    messages: n("SELECT COUNT(*) AS n FROM league_messages WHERE kind = 'chat'"),
    messages7d: n("SELECT COUNT(*) AS n FROM league_messages WHERE kind = 'chat' AND created_at >= ?", [since7]),
    players: n('SELECT COUNT(*) AS n FROM real_players WHERE active = 1'),
    unavailablePlayers: n('SELECT COUNT(*) AS n FROM real_players WHERE active = 1 AND unavailable = 1'),
    currentGameweek: current ?? null,
    lastClosedGameweek: lastClosed ?? null,
    signupsPerDay: series(db, 'SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS n FROM users WHERE created_at >= ? GROUP BY day', days),
    messagesPerDay: series(
      db,
      "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS n FROM league_messages WHERE kind = 'chat' AND created_at >= ? GROUP BY day",
      days,
    ),
    maintenance: getMaintenance(db),
    announcement: activeAnnouncement(db),
  };
}

// ---------------------------------------------------------------- Comptes

const USER_SORTS = {
  username: 'u.username COLLATE NOCASE',
  created_at: 'u.created_at',
  last_seen_at: 'u.last_seen_at',
  leagues: 'leagues',
  messages: 'messages',
} as const;

export function searchUsers(
  db: Db,
  opts: { q?: string; filter: 'all' | 'suspended' | 'provisional' | 'inactive' | 'active' | 'online' | 'muted' | 'staff'; sort: keyof typeof USER_SORTS; dir: 'asc' | 'desc'; page: number; pageSize: number },
) {
  const cond: string[] = [];
  const params: (string | number)[] = [];
  if (opts.q) {
    cond.push('u.username LIKE ?');
    params.push(`%${opts.q}%`);
  }
  const since30 = new Date(Date.now() - 30 * DAY).toISOString();
  if (opts.filter === 'suspended') cond.push('u.suspended = 1');
  if (opts.filter === 'provisional') cond.push('u.must_change_password = 1');
  if (opts.filter === 'active') cond.push('u.suspended = 0');
  if (opts.filter === 'online') {
    cond.push('u.last_seen_at > ?');
    params.push(new Date(Date.now() - 2 * 60_000).toISOString());
  }
  if (opts.filter === 'muted') {
    cond.push('u.muted_until > ?');
    params.push(new Date().toISOString());
  }
  if (opts.filter === 'staff') cond.push("(u.role <> 'membre' OR u.permissions <> '[]')");
  if (opts.filter === 'inactive') {
    cond.push('(u.last_seen_at IS NULL OR u.last_seen_at < ?)');
    params.push(since30);
  }
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const total = get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM users u ${where}`, params)!.n;
  const order = `${USER_SORTS[opts.sort]} ${opts.dir === 'asc' ? 'ASC' : 'DESC'} NULLS LAST, u.id DESC`;
  const rows = all(
    db,
    `SELECT u.id, u.username, u.created_at, u.must_change_password, u.suspended, u.suspended_reason, u.last_seen_at,
            u.role, u.permissions, u.muted_until, u.muted_reason,
            (u.last_seen_at > ?) AS online,
            (SELECT COUNT(*) FROM league_members m WHERE m.user_id = u.id) AS leagues,
            (SELECT COUNT(*) FROM chat_messages c WHERE c.user_id = u.id) AS messages
       FROM users u ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [new Date(Date.now() - 2 * 60_000).toISOString(), ...params, opts.pageSize, (opts.page - 1) * opts.pageSize],
  );
  return { total, page: opts.page, pageSize: opts.pageSize, rows };
}

export function setSuspended(db: Db, userId: number, suspended: boolean, reason?: string | null) {
  const user = get<{ username: string }>(db, 'SELECT username FROM users WHERE id = ?', [userId]);
  if (!user) throw notFound('Compte introuvable');
  run(db, 'UPDATE users SET suspended = ?, suspended_reason = ? WHERE id = ?', [suspended ? 1 : 0, suspended ? reason?.trim() || null : null, userId]);
  return { id: userId, username: user.username, suspended };
}

// ---------------------------------------------------------------- Ligues

export function leagueAdminDetail(db: Db, leagueId: number) {
  const league = get<{ id: number; name: string; status: string; owner_id: number | null }>(
    db,
    `SELECT l.*, (SELECT username FROM users WHERE id = l.owner_id) AS owner_username FROM leagues l WHERE l.id = ?`,
    [leagueId],
  );
  if (!league) throw notFound('Ligue introuvable');
  const members = all(
    db,
    `SELECT m.id, m.team_name, m.budget_remaining, m.joined_at, m.user_id, m.is_bot, u.username, u.suspended,
            (m.user_id IS NOT NULL AND m.user_id = ?) AS is_owner,
            (SELECT COUNT(*) FROM league_rosters r WHERE r.member_id = m.id) AS roster_size
       FROM league_members m LEFT JOIN users u ON u.id = m.user_id
      WHERE m.league_id = ? ORDER BY m.joined_at`,
    [league.owner_id, leagueId],
  );
  return { ...league, members };
}

export function renameLeague(db: Db, leagueId: number, name: string) {
  const r = run(db, 'UPDATE leagues SET name = ? WHERE id = ?', [name.trim(), leagueId]);
  if (r.changes === 0) throw notFound('Ligue introuvable');
  return leagueAdminDetail(db, leagueId);
}

export function transferOwnership(db: Db, leagueId: number, memberId: number) {
  const m = get<{ user_id: number | null; team_name: string }>(db, 'SELECT user_id, team_name FROM league_members WHERE id = ? AND league_id = ?', [memberId, leagueId]);
  if (!m) throw notFound('Manager introuvable dans cette ligue');
  if (!m.user_id) throw badRequest('Ce compte a été supprimé : choisis un autre manager');
  run(db, 'UPDATE leagues SET owner_id = ? WHERE id = ?', [m.user_id, leagueId]);
  postSystem(db, leagueId, `👑 ${m.team_name} devient président(e) de la ligue.`);
  return leagueAdminDetail(db, leagueId);
}

/** Exclut un manager pendant le mercato : son équipe disparaît, ses joueurs redeviennent libres. */
export function excludeMember(db: Db, leagueId: number, memberId: number) {
  return tx(db, () => {
    const league = get<{ status: string; owner_id: number | null }>(db, 'SELECT status, owner_id FROM leagues WHERE id = ?', [leagueId]);
    if (!league) throw notFound('Ligue introuvable');
    if (league.status !== 'mercato') throw badRequest('On ne peut exclure un manager que pendant le mercato (avant le début de la saison)');
    const m = get<{ user_id: number | null; team_name: string }>(db, 'SELECT user_id, team_name FROM league_members WHERE id = ? AND league_id = ?', [memberId, leagueId]);
    if (!m) throw notFound('Manager introuvable dans cette ligue');
    if (m.user_id !== null && m.user_id === league.owner_id) throw badRequest('Transfère d’abord la présidence à un autre manager');
    const freed = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_rosters WHERE member_id = ?', [memberId])!.n;
    // Effectif, enchères et compos partent en cascade ; les messages restent (auteur effacé).
    run(db, 'DELETE FROM league_members WHERE id = ?', [memberId]);
    postSystem(db, leagueId, `🚪 ${m.team_name} a quitté la ligue (décision de l’organisateur). ${plural(freed, 'joueur redevient libre', 'joueurs redeviennent libres')}.`);
    return { excluded: memberId, team_name: m.team_name, freedPlayers: freed };
  });
}

// ---------------------------------------------------------------- Joueurs réels

export function searchPlayers(
  db: Db,
  opts: { q?: string; club?: string; position?: Position; status: 'all' | 'available' | 'unavailable' | 'inactive' | 'nophoto'; page: number; pageSize: number },
) {
  const cond: string[] = [];
  const params: (string | number)[] = [];
  if (opts.q) {
    cond.push("(p.first_name || ' ' || p.last_name LIKE ? OR p.last_name LIKE ?)");
    params.push(`%${opts.q}%`, `%${opts.q}%`);
  }
  if (opts.club) {
    cond.push('p.club = ?');
    params.push(opts.club);
  }
  if (opts.position) {
    cond.push('p.position = ?');
    params.push(opts.position);
  }
  if (opts.status === 'available') cond.push('p.active = 1 AND p.unavailable = 0');
  if (opts.status === 'unavailable') cond.push('p.unavailable = 1');
  if (opts.status === 'inactive') cond.push('p.active = 0');
  if (opts.status === 'nophoto') cond.push('p.active = 1 AND p.photo_file IS NULL');
  const where = cond.length ? `WHERE ${cond.join(' AND ')}` : '';
  const total = get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM real_players p ${where}`, params)!.n;
  const rows = all(
    db,
    `SELECT p.*, ('/photos/' || p.photo_file) AS photo, (SELECT COUNT(*) FROM league_rosters r WHERE r.player_id = p.id) AS owned_in,
            (SELECT COUNT(*) FROM real_match_stats s WHERE s.player_id = p.id) AS matches
       FROM real_players p ${where} ORDER BY p.last_name COLLATE NOCASE, p.first_name COLLATE NOCASE LIMIT ? OFFSET ?`,
    [...params, opts.pageSize, (opts.page - 1) * opts.pageSize],
  );
  const clubs = all<{ club: string }>(db, 'SELECT DISTINCT club FROM real_players ORDER BY club').map((r) => r.club);
  return { total, page: opts.page, pageSize: opts.pageSize, rows, clubs };
}

export interface PlayerInput {
  first_name: string;
  last_name: string;
  club: string;
  position: Position;
  price: number;
  unavailable?: boolean;
  active?: boolean;
}

export function createPlayer(db: Db, p: PlayerInput) {
  if (get(db, 'SELECT 1 FROM real_players WHERE first_name = ? AND last_name = ? AND club = ?', [p.first_name, p.last_name, p.club])) {
    throw badRequest('Ce joueur existe déjà dans ce club');
  }
  const { lastId } = run(
    db,
    'INSERT INTO real_players (first_name, last_name, club, position, price, active, unavailable, edited) VALUES (?, ?, ?, ?, ?, 1, ?, 1)',
    [p.first_name, p.last_name, p.club, p.position, p.price, p.unavailable ? 1 : 0],
  );
  return get<Record<string, unknown> & { id: number }>(db, 'SELECT * FROM real_players WHERE id = ?', [lastId])!;
}

export function updatePlayer(db: Db, id: number, p: Partial<PlayerInput>) {
  const cur = get<Record<string, unknown>>(db, 'SELECT * FROM real_players WHERE id = ?', [id]);
  if (!cur) throw notFound('Joueur introuvable');
  const sets: string[] = [];
  const params: (string | number)[] = [];
  const map: [keyof PlayerInput, string][] = [
    ['first_name', 'first_name'], ['last_name', 'last_name'], ['club', 'club'], ['position', 'position'], ['price', 'price'],
  ];
  for (const [k, col] of map) {
    if (p[k] !== undefined) {
      sets.push(`${col} = ?`);
      params.push(p[k] as string | number);
    }
  }
  if (p.unavailable !== undefined) {
    sets.push('unavailable = ?');
    params.push(p.unavailable ? 1 : 0);
  }
  if (p.active !== undefined) {
    sets.push('active = ?');
    params.push(p.active ? 1 : 0);
  }
  if (!sets.length) return cur;
  // Fiche corrigée à la main : la mise à jour automatique n'y touche plus (l'état « indisponible », lui, n'est jamais automatique).
  if (sets.length > (p.unavailable === undefined ? 0 : 1)) sets.push('edited = 1');
  try {
    run(db, `UPDATE real_players SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
  } catch (e) {
    if (/UNIQUE/.test((e as Error).message)) throw badRequest('Un joueur avec ce nom existe déjà dans ce club');
    throw e;
  }
  return get(db, 'SELECT * FROM real_players WHERE id = ?', [id]);
}

// ---------------------------------------------------------------- Import CSV : aperçu sans écrire

export interface PreviewRow {
  line: number;
  ok: boolean;
  error?: string;
  data: Record<string, string | number>;
  action?: 'création' | 'mise à jour';
}

export function previewImport(db: Db, kind: 'players' | 'stats', csv: string) {
  const rows = parseCsv(csv);
  const out: PreviewRow[] = rows.map((r, i) => (kind === 'players' ? previewPlayer(db, r, i + 2) : previewStat(db, r, i + 2)));
  return {
    kind,
    total: out.length,
    valid: out.filter((r) => r.ok).length,
    invalid: out.filter((r) => !r.ok).length,
    rows: out.slice(0, 500),
  };
}

function previewPlayer(db: Db, r: Record<string, string>, line: number): PreviewRow {
  const position = toPosition(r.poste ?? '');
  const price = Number(r.prix ?? 5);
  const data = { prenom: r.prenom ?? '', nom: r.nom ?? '', club: r.club ?? '', poste: position ?? r.poste ?? '', prix: r.prix ?? '' };
  const missing = ['prenom', 'nom', 'club'].filter((k) => !r[k]);
  if (missing.length) return { line, ok: false, error: `Colonne(s) vide(s) : ${missing.join(', ')}`, data };
  if (!position) return { line, ok: false, error: `Poste inconnu « ${r.poste ?? ''} » (${POSITIONS.join(', ')})`, data };
  if (!Number.isFinite(price) || price < 1) return { line, ok: false, error: 'Prix invalide (nombre ≥ 1)', data };
  const exists = get(db, 'SELECT 1 FROM real_players WHERE first_name = ? AND last_name = ? AND club = ?', [r.prenom, r.nom, r.club]);
  return { line, ok: true, data, action: exists ? 'mise à jour' : 'création' };
}

function previewStat(db: Db, r: Record<string, string>, line: number): PreviewRow {
  const data = {
    journee: r.journee ?? '', prenom: r.prenom ?? '', nom: r.nom ?? '', club: r.club ?? '', minutes: r.minutes ?? '',
    note: r.note ?? '', essais: r.essais ?? '', transformations: r.transformations ?? '', penalites: r.penalites ?? '', drops: r.drops ?? '',
  };
  const player = get<{ id: number }>(
    db,
    'SELECT id FROM real_players WHERE first_name = ? COLLATE NOCASE AND last_name = ? COLLATE NOCASE AND club = ? COLLATE NOCASE',
    [r.prenom ?? '', r.nom ?? '', r.club ?? ''],
  );
  if (!player) return { line, ok: false, error: 'Joueur inconnu (prénom + nom + club)', data };
  const gw = Number(r.journee);
  if (!get(db, 'SELECT 1 FROM gameweeks WHERE number = ?', [gw])) return { line, ok: false, error: `Journée « ${r.journee ?? ''} » inexistante`, data };
  const rating = Number((r.note ?? '').replace(',', '.'));
  if (!(rating >= 0 && rating <= 10) || (r.note ?? '') === '') return { line, ok: false, error: 'Note invalide (entre 0 et 10)', data };
  const exists = get(db, 'SELECT 1 FROM real_match_stats WHERE player_id = ? AND gameweek = ?', [player.id, gw]);
  return { line, ok: true, data, action: exists ? 'mise à jour' : 'création' };
}

// ---------------------------------------------------------------- Stats manuelles

export function statsForGameweek(db: Db, gameweek: number, q?: string, club?: string) {
  const cond = ['p.active = 1'];
  const params: (string | number)[] = [gameweek];
  if (q) {
    cond.push("(p.first_name || ' ' || p.last_name LIKE ? OR p.last_name LIKE ?)");
    params.push(`%${q}%`, `%${q}%`);
  }
  if (club) {
    cond.push('p.club = ?');
    params.push(club);
  }
  return all(
    db,
    `SELECT p.id AS player_id, p.first_name, p.last_name, p.club, p.position, p.unavailable,
            s.minutes, s.rating, s.tries, s.conversions, s.penalties, s.drop_goals, (s.id IS NOT NULL) AS has_stats
       FROM real_players p LEFT JOIN real_match_stats s ON s.player_id = p.id AND s.gameweek = ?
      WHERE ${cond.join(' AND ')}
      ORDER BY p.club, p.last_name LIMIT 60`,
    params,
  );
}

export interface ManualStats {
  playerId: number;
  gameweek: number;
  played: boolean;
  minutes: number;
  rating: number;
  tries: number;
  conversions: number;
  penalties: number;
  drop_goals: number;
}

export function saveManualStats(db: Db, s: ManualStats) {
  const player = get<{ first_name: string; last_name: string }>(db, 'SELECT first_name, last_name FROM real_players WHERE id = ?', [s.playerId]);
  if (!player) throw notFound('Joueur introuvable');
  if (!get(db, 'SELECT 1 FROM gameweeks WHERE number = ?', [s.gameweek])) throw notFound('Journée introuvable');
  // « N'a pas joué » = 0 minute : le joueur sera remplacé par un remplaçant de sa ligne.
  const minutes = s.played ? Math.max(1, s.minutes) : 0;
  const v = s.played ? s : { ...s, rating: 0, tries: 0, conversions: 0, penalties: 0, drop_goals: 0 };
  run(
    db,
    `INSERT INTO real_match_stats (player_id, gameweek, minutes, rating, tries, conversions, penalties, drop_goals)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (player_id, gameweek) DO UPDATE SET minutes = excluded.minutes, rating = excluded.rating, tries = excluded.tries,
       conversions = excluded.conversions, penalties = excluded.penalties, drop_goals = excluded.drop_goals, source = NULL`,
    [s.playerId, s.gameweek, minutes, v.rating, v.tries, v.conversions, v.penalties, v.drop_goals],
  );
  return { ...get(db, 'SELECT * FROM real_match_stats WHERE player_id = ? AND gameweek = ?', [s.playerId, s.gameweek])!, player: `${player.first_name} ${player.last_name}` };
}

export function deleteStats(db: Db, playerId: number, gameweek: number) {
  const r = run(db, 'DELETE FROM real_match_stats WHERE player_id = ? AND gameweek = ?', [playerId, gameweek]);
  if (r.changes === 0) throw notFound('Aucune stat pour ce joueur sur cette journée');
  return { deleted: true };
}

// ---------------------------------------------------------------- Journées

export function listGameweeksAdmin(db: Db) {
  return all(
    db,
    `SELECT g.*, (SELECT COUNT(*) FROM real_match_stats s WHERE s.gameweek = g.number) AS stats_count,
            (SELECT COUNT(*) FROM league_fixtures f WHERE f.gameweek = g.number) AS fixtures,
            (SELECT COUNT(*) FROM real_matches m WHERE m.gameweek = g.number) AS real_matches,
            (SELECT COUNT(*) FROM real_matches m WHERE m.gameweek = g.number AND m.status = 'finished') AS real_finished
       FROM gameweeks g ORDER BY g.number`,
  );
}

// ---------------------------------------------------------------- Sauvegardes

/** Dossier des sauvegardes : <dossier de la base>/sauvegardes (comme scripts/bremus.sh). */
export function backupDir(): string {
  return resolve(process.env.BACKUP_DIR ?? join(dirname(resolve(config.databasePath)), 'sauvegardes'));
}

const BACKUP_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(db|sqlite|sqlite3|bak)$/;

export function listBackups(dir = backupDir()) {
  if (!existsSync(dir)) return { dir, files: [] };
  const files = readdirSync(dir)
    .filter((f) => BACKUP_NAME.test(f))
    .map((f) => {
      const st = statSync(join(dir, f));
      return { name: f, size: st.size, modified: st.mtime.toISOString() };
    })
    .sort((a, b) => b.modified.localeCompare(a.modified));
  return { dir, files };
}

export function createBackup(db: Db, dir = backupDir()) {
  mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);
  let name = `admin-${stamp}.db`;
  for (let i = 2; existsSync(join(dir, name)); i++) name = `admin-${stamp}-${i}.db`;
  const target = join(dir, name);
  db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
  return { name, size: statSync(target).size, modified: statSync(target).mtime.toISOString() };
}

/** Chemin sûr d'une sauvegarde (refuse ../, sous-dossiers et noms exotiques). */
export function resolveBackup(name: string, dir = backupDir()) {
  if (name !== basename(name) || name.includes('..') || !BACKUP_NAME.test(name)) throw badRequest('Nom de fichier invalide');
  const full = resolve(dir, name);
  if (!full.startsWith(resolve(dir) + sep)) throw badRequest('Nom de fichier invalide');
  if (!existsSync(full) || !statSync(full).isFile()) throw notFound('Sauvegarde introuvable');
  return { full, size: statSync(full).size, stream: () => createReadStream(full) };
}

// ---------------------------------------------------------------- Santé du serveur

/** Requêtes et erreurs depuis le démarrage (page admin et MCP). */
export const counters = { requests: 0, errors: 0, startedAt: Date.now() };

export function health(db: Db, stats: { requests: number; errors: number; startedAt: number }) {
  const page = get<{ page_count: number }>(db, 'PRAGMA page_count')!.page_count;
  const size = get<{ page_size: number }>(db, 'PRAGMA page_size')!.page_size;
  let fileSize: number | null = null;
  const path = resolve(config.databasePath);
  try {
    if (existsSync(path)) fileSize = statSync(path).size + (existsSync(`${path}-wal`) ? statSync(`${path}-wal`).size : 0);
  } catch {
    fileSize = null;
  }
  const mem = process.memoryUsage();
  const lastClosed = get<{ number: number; label: string; closed_at: string }>(
    db, 'SELECT number, label, closed_at FROM gameweeks WHERE closed_at IS NOT NULL ORDER BY closed_at DESC LIMIT 1',
  );
  return {
    version: process.env.BREMUS_VERSION ?? 'dev',
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    uptimeSeconds: Math.round(process.uptime()),
    appUptimeSeconds: Math.round((Date.now() - stats.startedAt) / 1000),
    dbPath: config.databasePath,
    dbSize: page * size,
    dbFileSize: fileSize,
    memory: { rss: mem.rss, heapUsed: mem.heapUsed, heapTotal: mem.heapTotal },
    requests: stats.requests,
    serverErrors: stats.errors,
    lastClosedGameweek: lastClosed ?? null,
    backups: listBackups().files.length,
    maintenance: getMaintenance(db),
    now: nowIso(),
  };
}
