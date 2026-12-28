import { hashPassword, signToken, verifyPassword } from '../auth.ts';
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest, HttpError } from '../errors.ts';
import { replaceByBot } from './bots.ts';
import { postSystem } from './feed.ts';
import { effectivePermissions, mutedUntil, roleOf } from './roles.ts';

export interface UserRow {
  id: number;
  username: string;
  password_hash: string;
  accepted_terms_at: string;
  token_version: number;
  must_change_password: number;
  created_at: string;
  /** 1 = compte suspendu par l'admin (colonne ajoutée via EXTRA_COLUMNS). */
  suspended?: number;
  suspended_reason?: string | null;
  last_seen_at?: string | null;
  role?: string;
  permissions?: string;
  muted_until?: string | null;
  muted_reason?: string | null;
  chat_read_id?: number;
}

/** Compte suspendu par l'admin : plus de connexion ni d'accès à l'API. */
export function assertNotSuspended(user: UserRow) {
  if (user.suspended) {
    const reason = user.suspended_reason ? ` (motif : ${user.suspended_reason})` : '';
    throw new HttpError(403, `Ton compte est suspendu par l’organisateur du serveur${reason}. Contacte-le pour en savoir plus.`);
  }
}

export function publicUser(u: UserRow) {
  return {
    id: u.id,
    username: u.username,
    created_at: u.created_at,
    mustChangePassword: !!u.must_change_password,
    role: roleOf(u),
    permissions: effectivePermissions(u),
    mutedUntil: mutedUntil(u),
  };
}

function session(user: UserRow) {
  return { token: signToken(user.id, user.token_version), user: publicUser(user) };
}

export function register(db: Db, username: string, password: string) {
  if (get(db, 'SELECT 1 FROM users WHERE username = ?', [username])) throw badRequest('Ce nom d’utilisateur est déjà pris');
  const { lastId } = run(db, 'INSERT INTO users (username, password_hash, accepted_terms_at) VALUES (?, ?, ?)', [
    username, hashPassword(password), new Date().toISOString(),
  ]);
  return session(get<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [lastId])!);
}

export function login(db: Db, username: string, password: string) {
  const user = get<UserRow>(db, 'SELECT * FROM users WHERE username = ?', [username]);
  if (!user || !verifyPassword(password, user.password_hash)) throw new HttpError(401, 'Nom d’utilisateur ou mot de passe incorrect');
  assertNotSuspended(user);
  return session(user);
}

/** Changement de mot de passe par le joueur lui-même (ancien mot de passe obligatoire). Déconnecte ses autres appareils. */
export function changePassword(db: Db, userId: number, currentPassword: string, newPassword: string) {
  const user = get<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [userId]);
  if (!user) throw badRequest('Compte introuvable');
  if (!verifyPassword(currentPassword, user.password_hash)) throw badRequest('Mot de passe actuel incorrect');
  if (currentPassword === newPassword) throw badRequest('Choisis un mot de passe différent de l’actuel');
  run(db, 'UPDATE users SET password_hash = ?, token_version = token_version + 1, must_change_password = 0 WHERE id = ?', [
    hashPassword(newPassword), userId,
  ]);
  return session(get<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [userId])!);
}

/**
 * Suppression de compte (exigence Apple / Google / RGPD).
 * Les données personnelles sont supprimées ; les équipes restent anonymisées pour que
 * le calendrier et le classement des ligues des autres joueurs restent cohérents.
 */
export function deleteAccount(db: Db, userId: number, password: string) {
  return tx(db, () => {
    const user = get<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [userId]);
    if (!user) throw badRequest('Compte introuvable');
    if (!verifyPassword(password, user.password_hash)) throw new HttpError(401, 'Mot de passe incorrect');
    return eraseUser(db, userId);
  });
}

/** Suppression demandée à l'administrateur (joueur sans accès à l'appli, ou modération). */
export function adminDeleteAccount(db: Db, userId: number) {
  return tx(db, () => {
    const user = get<{ username: string }>(db, 'SELECT username FROM users WHERE id = ?', [userId]);
    if (!user) throw badRequest('Compte introuvable');
    return { ...eraseUser(db, userId), username: user.username };
  });
}

/** Efface un compte (à appeler dans une transaction). Ses équipes suivent la même règle que « quitter la ligue ». */
function eraseUser(db: Db, userId: number) {
  // Transfert de la présidence des ligues au manager le plus ancien encore présent.
  for (const l of all<{ id: number }>(db, 'SELECT id FROM leagues WHERE owner_id = ?', [userId])) {
    const heir = get<{ user_id: number }>(
      db,
      'SELECT user_id FROM league_members WHERE league_id = ? AND user_id IS NOT NULL AND user_id <> ? ORDER BY joined_at LIMIT 1',
      [l.id, userId],
    );
    run(db, 'UPDATE leagues SET owner_id = ? WHERE id = ?', [heir?.user_id ?? null, l.id]);
  }
  // Ligues sans plus aucun membre réel : supprimées entièrement.
  for (const l of all<{ league_id: number }>(db, 'SELECT league_id FROM league_members WHERE user_id = ?', [userId])) {
    const others = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_members WHERE league_id = ? AND user_id IS NOT NULL AND user_id <> ?', [l.league_id, userId])!.n;
    if (others === 0) run(db, 'DELETE FROM leagues WHERE id = ?', [l.league_id]);
  }
  // Messages écrits au Comptoir : effacés (données personnelles). Le fil d'actu automatique reste.
  run(db, `DELETE FROM league_messages WHERE kind = 'chat' AND member_id IN (SELECT id FROM league_members WHERE user_id = ?)`, [userId]);
  // Mercato : l'équipe disparaît. Saison en cours : un bot la reprend. Saison finie : elle reste au classement, sans nom.
  for (const m of all<{ id: number; league_id: number; status: string }>(db, 'SELECT m.id, m.league_id, l.status FROM league_members m JOIN leagues l ON l.id = m.league_id WHERE m.user_id = ?', [userId])) {
    if (m.status === 'mercato') {
      run(db, 'DELETE FROM league_members WHERE id = ?', [m.id]);
      postSystem(db, m.league_id, '🚪 Un manager a supprimé son compte. Ses joueurs redeviennent libres.');
    } else if (m.status === 'season') {
      postSystem(db, m.league_id, `🚪 Un manager a supprimé son compte : ${replaceByBot(db, m.league_id, m.id)} reprend l’équipe.`);
    }
  }
  run(db, "UPDATE league_members SET team_name = 'Équipe supprimée', badge_emoji = NULL, badge_color1 = NULL, badge_color2 = NULL, motto = NULL WHERE user_id = ?", [userId]);
  run(db, 'DELETE FROM chat_messages WHERE user_id = ?', [userId]);
  run(db, 'DELETE FROM direct_messages WHERE from_id = ? OR to_id = ?', [userId, userId]);
  run(db, 'DELETE FROM friend_requests WHERE from_id = ? OR to_id = ?', [userId, userId]);
  run(db, 'DELETE FROM friendships WHERE user_a = ? OR user_b = ?', [userId, userId]);
  run(db, 'DELETE FROM user_blocks WHERE blocker_id = ? OR blocked_id = ?', [userId, userId]);
  run(db, 'UPDATE chat_reports SET message_text = ? WHERE author_id = ?', ['(compte supprimé)', userId]);
  // ON DELETE SET NULL sur league_members.user_id et leagues.owner_id.
  run(db, 'DELETE FROM users WHERE id = ?', [userId]);
  return { deleted: true };
}
