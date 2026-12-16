import { generateResetCode, hashCode, hashPassword, signToken, verifyPassword } from '../auth.ts';
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest, HttpError } from '../errors.ts';

export interface UserRow {
  id: number;
  email: string;
  username: string;
  password_hash: string;
  accepted_terms_at: string;
  token_version: number;
  created_at: string;
}

export function publicUser(u: UserRow) {
  return { id: u.id, email: u.email, username: u.username, created_at: u.created_at };
}

export function register(db: Db, email: string, username: string, password: string) {
  if (get(db, 'SELECT 1 FROM users WHERE email = ?', [email])) throw badRequest('Un compte existe déjà avec cet e-mail');
  if (get(db, 'SELECT 1 FROM users WHERE username = ?', [username])) throw badRequest('Ce pseudo est déjà pris');
  const { lastId } = run(db, 'INSERT INTO users (email, username, password_hash, accepted_terms_at) VALUES (?, ?, ?, ?)', [
    email, username, hashPassword(password), new Date().toISOString(),
  ]);
  const user = get<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [lastId])!;
  return { token: signToken(user.id, user.token_version), user: publicUser(user) };
}

export function login(db: Db, email: string, password: string) {
  const user = get<UserRow>(db, 'SELECT * FROM users WHERE email = ?', [email]);
  if (!user || !verifyPassword(password, user.password_hash)) throw new HttpError(401, 'E-mail ou mot de passe incorrect');
  return { token: signToken(user.id, user.token_version), user: publicUser(user) };
}

/** Crée un code de réinitialisation (valable 15 min). Retourne null si l'e-mail est inconnu (sans le révéler au client). */
export function createPasswordReset(db: Db, email: string): { user: UserRow; code: string } | null {
  const user = get<UserRow>(db, 'SELECT * FROM users WHERE email = ?', [email]);
  if (!user) return null;
  const code = generateResetCode();
  run(db, 'UPDATE password_resets SET used = 1 WHERE user_id = ?', [user.id]);
  run(db, 'INSERT INTO password_resets (user_id, code_hash, expires_at) VALUES (?, ?, ?)', [
    user.id, hashCode(code), new Date(Date.now() + 15 * 60 * 1000).toISOString(),
  ]);
  return { user, code };
}

export function resetPassword(db: Db, email: string, code: string, newPassword: string) {
  return tx(db, () => {
    const user = get<UserRow>(db, 'SELECT * FROM users WHERE email = ?', [email]);
    const reset = user
      ? get<{ id: number; code_hash: string; expires_at: string; attempts: number }>(
          db,
          'SELECT * FROM password_resets WHERE user_id = ? AND used = 0 ORDER BY id DESC LIMIT 1',
          [user.id],
        )
      : undefined;
    if (!user || !reset || reset.expires_at < new Date().toISOString() || reset.attempts >= 5) {
      throw badRequest('Code invalide ou expiré. Redemande un code.');
    }
    if (reset.code_hash !== hashCode(code)) {
      run(db, 'UPDATE password_resets SET attempts = attempts + 1 WHERE id = ?', [reset.id]);
      throw badRequest('Code incorrect');
    }
    run(db, 'UPDATE password_resets SET used = 1 WHERE id = ?', [reset.id]);
    run(db, 'UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?', [hashPassword(newPassword), user.id]);
    const fresh = get<UserRow>(db, 'SELECT * FROM users WHERE id = ?', [user.id])!;
    return { token: signToken(fresh.id, fresh.token_version), user: publicUser(fresh) };
  });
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
    run(
      db,
      `DELETE FROM mercato_bids WHERE status = 'pending' AND member_id IN (SELECT id FROM league_members WHERE user_id = ?)`,
      [userId],
    );
    run(db, "UPDATE league_members SET team_name = 'Équipe supprimée' WHERE user_id = ?", [userId]);
    // ON DELETE SET NULL sur league_members.user_id et leagues.owner_id ; CASCADE sur password_resets.
    run(db, 'DELETE FROM users WHERE id = ?', [userId]);
    return { deleted: true };
  });
}
