// Outils d'administration : import CSV des joueurs et des statistiques, gestion des journées.
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../auth.ts';
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest } from '../errors.ts';
import { POSITIONS, type Position } from '../rules/constants.ts';

/** Parse un CSV simple (séparateur ; ou , détecté automatiquement, 1re ligne = en-têtes). */
export function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
  if (lines.length < 2) return [];
  const sep = (lines[0].match(/;/g)?.length ?? 0) >= (lines[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  const norm = (s: string) => s.trim().replace(/^"|"$/g, '').trim();
  const headers = lines[0].split(sep).map((h) => norm(h).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''));
  return lines.slice(1).map((line) => {
    const cells = line.split(sep).map(norm);
    return Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? '']));
  });
}

const POSITION_ALIASES: Record<string, Position> = {
  PILIER: 'PIL', TALONNEUR: 'TAL', '2EME LIGNE': '2L', '2E LIGNE': '2L', 'DEUXIEME LIGNE': '2L',
  '3EME LIGNE': '3L', '3E LIGNE': '3L', 'TROISIEME LIGNE': '3L', 'DEMI DE MELEE': 'DM', 'DEMI D OUVERTURE': 'DO',
  OUVREUR: 'DO', CENTRE: 'CEN', AILIER: 'AIL', ARRIERE: 'ARR',
};

export function toPosition(raw: string): Position | null {
  const up = raw.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/'/g, ' ').trim();
  if ((POSITIONS as readonly string[]).includes(up)) return up as Position;
  return POSITION_ALIASES[up] ?? null;
}

/** Colonnes : prenom;nom;club;poste;prix */
export function importPlayers(db: Db, csv: string) {
  const rows = parseCsv(csv);
  const errors: string[] = [];
  let upserted = 0;
  tx(db, () => {
    rows.forEach((r, i) => {
      const position = toPosition(r.poste ?? '');
      const price = Number(r.prix ?? 5);
      if (!r.prenom || !r.nom || !r.club || !position || !Number.isFinite(price) || price < 1) {
        errors.push(`Ligne ${i + 2} ignorée (prenom/nom/club/poste/prix invalides)`);
        return;
      }
      run(
        db,
        `INSERT INTO real_players (first_name, last_name, club, position, price, active, edited) VALUES (?, ?, ?, ?, ?, 1, 1)
         ON CONFLICT (first_name, last_name, club) DO UPDATE SET position = excluded.position, price = excluded.price, active = 1, edited = 1`,
        [r.prenom, r.nom, r.club, position, Math.round(price)],
      );
      upserted++;
    });
  });
  return { upserted, errors };
}

/** Colonnes : journee;prenom;nom;club;minutes;note;essais;transformations;penalites;drops */
export function importStats(db: Db, csv: string) {
  const rows = parseCsv(csv);
  const errors: string[] = [];
  let upserted = 0;
  tx(db, () => {
    rows.forEach((r, i) => {
      const player = get<{ id: number }>(
        db,
        'SELECT id FROM real_players WHERE first_name = ? COLLATE NOCASE AND last_name = ? COLLATE NOCASE AND club = ? COLLATE NOCASE',
        [r.prenom ?? '', r.nom ?? '', r.club ?? ''],
      );
      const gw = Number(r.journee);
      const rating = Number((r.note ?? '').replace(',', '.'));
      if (!player || !get(db, 'SELECT 1 FROM gameweeks WHERE number = ?', [gw]) || !(rating >= 0 && rating <= 10)) {
        errors.push(`Ligne ${i + 2} ignorée (joueur inconnu, journée ou note invalide)`);
        return;
      }
      const int = (v: string | undefined) => Math.max(0, Math.round(Number(v || 0)) || 0);
      run(
        db,
        `INSERT INTO real_match_stats (player_id, gameweek, minutes, rating, tries, conversions, penalties, drop_goals)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (player_id, gameweek) DO UPDATE SET minutes = excluded.minutes, rating = excluded.rating, tries = excluded.tries,
           conversions = excluded.conversions, penalties = excluded.penalties, drop_goals = excluded.drop_goals, source = NULL`,
        [player.id, gw, int(r.minutes), rating, int(r.essais), int(r.transformations), int(r.penalites), int(r.drops)],
      );
      upserted++;
    });
  });
  return { upserted, errors };
}

export function updateGameweek(db: Db, number: number, firstKickoff: string, label?: string) {
  const d = new Date(firstKickoff);
  if (Number.isNaN(d.getTime())) throw badRequest('Date invalide');
  const exists = get(db, 'SELECT 1 FROM gameweeks WHERE number = ?', [number]);
  if (exists) {
    run(db, 'UPDATE gameweeks SET first_kickoff = ?, label = COALESCE(?, label), edited = 1 WHERE number = ?', [d.toISOString(), label ?? null, number]);
  } else {
    run(db, 'INSERT INTO gameweeks (number, label, first_kickoff, edited) VALUES (?, ?, ?, 1)', [number, label ?? `Journée ${number}`, d.toISOString()]);
  }
  return get(db, 'SELECT * FROM gameweeks WHERE number = ?', [number]);
}

export function overview(db: Db) {
  return {
    users: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM users')!.n,
    leagues: all(db, `SELECT l.id, l.name, l.status, l.invite_code, l.mercato_round, l.start_gameweek,
                             (SELECT COUNT(*) FROM league_members m WHERE m.league_id = l.id) AS members
                        FROM leagues l ORDER BY l.id DESC`),
    players: get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_players WHERE active = 1')!.n,
    gameweeks: all(db, `SELECT g.*, (SELECT COUNT(*) FROM real_match_stats s WHERE s.gameweek = g.number) AS stats_count
                          FROM gameweeks g ORDER BY g.number`),
  };
}

/** Liste des comptes (pour aider un joueur qui a perdu son accès). */
export function listUsers(db: Db) {
  return all(
    db,
    `SELECT u.id, u.username, u.created_at, u.must_change_password,
            (SELECT COUNT(*) FROM league_members m WHERE m.user_id = u.id) AS leagues
       FROM users u ORDER BY u.created_at DESC`,
  );
}

/**
 * Mot de passe oublié : l'admin génère un mot de passe provisoire à transmettre au joueur.
 * Ses sessions en cours sont déconnectées et l'appli lui demandera d'en choisir un nouveau.
 */
export function adminResetPassword(db: Db, userId: number) {
  const user = get<{ id: number; username: string }>(db, 'SELECT id, username FROM users WHERE id = ?', [userId]);
  if (!user) throw badRequest('Compte introuvable');
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = randomBytes(10);
  const temp = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  run(db, 'UPDATE users SET password_hash = ?, token_version = token_version + 1, must_change_password = 1 WHERE id = ?', [hashPassword(temp), userId]);
  return { username: user.username, temporaryPassword: temp };
}

/** Supprime une ligue et tout son contenu (effectifs, matchs, messages). */
export function deleteLeague(db: Db, leagueId: number) {
  const r = run(db, 'DELETE FROM leagues WHERE id = ?', [leagueId]);
  if (r.changes === 0) throw badRequest('Ligue introuvable');
  return { deleted: leagueId };
}

/** Journées à calculer automatiquement : coup d'envoi passé depuis `hours` heures, notes importées, pas encore calculées. */
export function gameweeksReadyToClose(db: Db, hours: number) {
  const limit = new Date(Date.now() - hours * 3600_000).toISOString();
  return all<{ number: number }>(
    db,
    `SELECT g.number FROM gameweeks g
      WHERE g.closed_at IS NULL AND g.first_kickoff <= ?
        AND NOT EXISTS (SELECT 1 FROM real_matches r WHERE r.gameweek = g.number)
        AND EXISTS (SELECT 1 FROM real_match_stats s WHERE s.gameweek = g.number)
        AND EXISTS (SELECT 1 FROM league_fixtures f WHERE f.gameweek = g.number AND f.status = 'scheduled')
      ORDER BY g.number`,
    [limit],
  ).map((g) => g.number);
}

/** Modération du Comptoir : derniers messages écrits par les managers (toutes ligues). */
export function listRecentMessages(db: Db, limit = 100) {
  return all(
    db,
    `SELECT m.id, m.body, m.created_at, m.league_id, l.name AS league_name,
            COALESCE(lm.team_name, 'Équipe supprimée') AS team_name, u.username
       FROM league_messages m
       JOIN leagues l ON l.id = m.league_id
       LEFT JOIN league_members lm ON lm.id = m.member_id
       LEFT JOIN users u ON u.id = lm.user_id
      WHERE m.kind = 'chat'
      ORDER BY m.id DESC LIMIT ?`,
    [limit],
  );
}

/** Retire un message du Comptoir (contenu contraire aux conditions d'utilisation, ou demande de son auteur). */
export function deleteMessage(db: Db, messageId: number) {
  const r = run(db, "DELETE FROM league_messages WHERE id = ? AND kind = 'chat'", [messageId]);
  if (r.changes === 0) throw badRequest('Message introuvable');
  return { deleted: messageId };
}
