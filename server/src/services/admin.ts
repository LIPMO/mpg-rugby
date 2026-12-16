// Outils d'administration : import CSV des joueurs et des statistiques, gestion des journées.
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

function toPosition(raw: string): Position | null {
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
        `INSERT INTO real_players (first_name, last_name, club, position, price, active) VALUES (?, ?, ?, ?, ?, 1)
         ON CONFLICT (first_name, last_name, club) DO UPDATE SET position = excluded.position, price = excluded.price, active = 1`,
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
           conversions = excluded.conversions, penalties = excluded.penalties, drop_goals = excluded.drop_goals`,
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
    run(db, 'UPDATE gameweeks SET first_kickoff = ?, label = COALESCE(?, label) WHERE number = ?', [d.toISOString(), label ?? null, number]);
  } else {
    run(db, 'INSERT INTO gameweeks (number, label, first_kickoff) VALUES (?, ?, ?)', [number, label ?? `Journée ${number}`, d.toISOString()]);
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
