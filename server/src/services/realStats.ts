// Notes des joueurs pour un match réel : estimées par le moteur, ou issues d'une feuille de match saisie.
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import type { Position } from '../rules/constants.ts';
import { foldName } from '../top14/clubs.ts';
import { type EnginePlayer, playSide, type SheetEntry } from '../top14/engine.ts';
import { plural } from '../text.ts';

export interface RealMatchRow {
  id: number;
  season: string;
  gameweek: number;
  home: string;
  away: string;
  kickoff: string | null;
  status: 'scheduled' | 'live' | 'finished' | 'postponed';
  home_score: number | null;
  away_score: number | null;
  home_tries: number | null;
  away_tries: number | null;
  stats_source: 'moteur' | 'feuille' | null;
  edited: number;
  provisional: number;
}

function clubPlayers(db: Db, club: string, sheet?: SheetEntry[]): EnginePlayer[] {
  const forced = (sheet ?? []).map((s) => s.playerId).filter(Number.isInteger);
  return all<{ id: number; position: Position; skill: number | null; price: number; nation: string | null; caps: number | null; season_tries: number; season_points: number }>(
    db,
    `SELECT id, position, skill, price, nation, caps, season_tries, season_points FROM real_players
      WHERE (club = ? AND active = 1 AND unavailable = 0) ${forced.length ? `OR id IN (${forced.join(',')})` : ''} ORDER BY id`,
    [club],
  ).map((p) => ({
    id: p.id, position: p.position, nation: p.nation, caps: p.caps ?? 9, seasonTries: p.season_tries, seasonPoints: p.season_points,
    skill: p.skill ?? Math.min(0.9, 0.12 + p.price / 60),
  }));
}

/** Au-delà de ce nombre de notes saisies pour un club, sa feuille est considérée comme complète. */
const FULL_SHEET = 15;

/**
 * Calcule les notes des deux équipes d'un match terminé. Sans feuille, le moteur les estime depuis le score réel.
 * Une note saisie à la main (source vide) ou une feuille déjà enregistrée n'est jamais écrasée par une estimation.
 */
export function computeRealMatch(db: Db, matchId: number, sheet?: { home: SheetEntry[]; away: SheetEntry[] }): number {
  const m = get<RealMatchRow>(db, 'SELECT * FROM real_matches WHERE id = ?', [matchId]);
  if (!m) throw notFound('Match introuvable');
  if (m.status !== 'finished' || m.home_score === null || m.away_score === null) {
    if (sheet) throw badRequest('Le score de ce match n’est pas encore connu');
    return 0;
  }
  if (!sheet && m.stats_source === 'feuille') return 0;
  const source = sheet ? 'feuille' : 'moteur';
  const sides = [
    { club: m.home, score: m.home_score, against: m.away_score, tries: m.home_tries, sheet: sheet?.home },
    { club: m.away, score: m.away_score, against: m.home_score, tries: m.away_tries, sheet: sheet?.away },
  ];
  let n = 0;
  tx(db, () => {
    for (const s of sides) {
      const manual = new Set(
        s.sheet ? [] : all<{ id: number }>(db, 'SELECT s.player_id AS id FROM real_match_stats s JOIN real_players p ON p.id = s.player_id WHERE s.gameweek = ? AND s.source IS NULL AND p.club = ?', [m.gameweek, s.club]).map((r) => r.id),
      );
      if (manual.size >= FULL_SHEET) continue;
      const players = clubPlayers(db, s.club, s.sheet);
      const lines = playSide({ players, score: s.score, against: s.against, tries: s.tries, sheet: s.sheet }, `${m.season}|${m.gameweek}|${m.home}|${m.away}|${s.club}`, m.kickoff);
      run(db, `DELETE FROM real_match_stats WHERE gameweek = ? ${s.sheet ? '' : 'AND source IS NOT NULL'} AND player_id IN (SELECT id FROM real_players WHERE club = ?)`, [m.gameweek, s.club]);
      for (const l of lines) {
        if (manual.has(l.playerId)) continue;
        run(
          db,
          `INSERT INTO real_match_stats (player_id, gameweek, minutes, rating, tries, conversions, penalties, drop_goals, source, started) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (player_id, gameweek) DO UPDATE SET minutes = excluded.minutes, rating = excluded.rating, tries = excluded.tries, conversions = excluded.conversions,
             penalties = excluded.penalties, drop_goals = excluded.drop_goals, source = excluded.source, started = excluded.started`,
          [l.playerId, m.gameweek, l.minutes, l.rating, l.tries, l.conversions, l.penalties, l.dropGoals, source, l.started ? 1 : 0],
        );
        n++;
      }
    }
    run(db, 'UPDATE real_matches SET stats_source = ? WHERE id = ?', [source, m.id]);
  });
  return n;
}

// ---------------------------------------------------------------- Saisies de l'admin ou de l'assistant

export interface SheetLine {
  nom: string;
  titulaire: boolean;
  minutes?: number;
  essais?: number;
  transformations?: number;
  penalites?: number;
  drops?: number;
  jaunes?: number;
  rouges?: number;
}

/** Retrouve un joueur d'après son nom tel qu'écrit sur une feuille : « Antoine Dupont », « A. Dupont », « DUPONT ». */
function byName(players: { id: number; first: string; last: string }[], raw: string) {
  const words = foldName(raw).split(' ').filter(Boolean);
  const has = (name: string) => foldName(name).split(' ').every((w) => words.includes(w));
  const same = players.filter((p) => has(p.last));
  if (same.length < 2) return same[0];
  const exact = same.filter((p) => has(p.first));
  if (exact.length === 1) return exact[0];
  const initial = same.filter((p) => words.some((w) => !foldName(p.last).split(' ').includes(w) && foldName(p.first).startsWith(w)));
  return initial.length === 1 ? initial[0] : undefined;
}

/** Enregistre la vraie composition des deux équipes : les notes sont recalculées pour les joueurs réellement alignés. */
export function saveSheet(db: Db, matchId: number, sheet: { domicile: SheetLine[]; exterieur: SheetLine[] }) {
  const m = get<RealMatchRow>(db, 'SELECT * FROM real_matches WHERE id = ?', [matchId]);
  if (!m) throw notFound('Match introuvable');
  const unknown: string[] = [];
  const read = (club: string, lines: SheetLine[]): SheetEntry[] => {
    const players = all<{ id: number; first: string; last: string }>(db, 'SELECT id, first_name AS first, last_name AS last FROM real_players WHERE club = ? OR previous_club = ?', [club, club]);
    const out = new Map<number, SheetEntry>();
    for (const l of lines) {
      const p = byName(players, l.nom);
      if (!p) unknown.push(`${l.nom} (${club})`);
      else out.set(p.id, { playerId: p.id, started: l.titulaire, minutes: l.minutes, tries: l.essais, conversions: l.transformations, penalties: l.penalites, dropGoals: l.drops, yellow: l.jaunes, red: l.rouges });
    }
    if (out.size < 12) throw badRequest(`${club} : seulement ${plural(out.size, 'joueur reconnu', 'joueurs reconnus')} sur ${lines.length}. Vérifie les noms : ${unknown.join(', ')}`);
    return [...out.values()];
  };
  const entries = { home: read(m.home, sheet.domicile), away: read(m.away, sheet.exterieur) };
  const rated = computeRealMatch(db, matchId, entries);
  const closed = !!get(db, 'SELECT 1 FROM gameweeks WHERE number = ? AND closed_at IS NOT NULL', [m.gameweek]);
  return { match: `${m.home} – ${m.away}`, gameweek: m.gameweek, rated, unknown, closed };
}

export interface MatchPatch {
  kickoff?: string | null;
  status?: RealMatchRow['status'];
  home_score?: number | null;
  away_score?: number | null;
  home_tries?: number | null;
  away_tries?: number | null;
}

/** Correction d'un match dans /admin. `auto: true` rend le match à la mise à jour automatique. */
export function editRealMatch(db: Db, matchId: number, patch: MatchPatch | { auto: true }) {
  const m = get<RealMatchRow>(db, 'SELECT * FROM real_matches WHERE id = ?', [matchId]);
  if (!m) throw notFound('Match introuvable');
  if ('auto' in patch) {
    run(db, 'UPDATE real_matches SET edited = 0 WHERE id = ?', [m.id]);
    return get<RealMatchRow>(db, 'SELECT * FROM real_matches WHERE id = ?', [m.id])!;
  }
  const n = { ...m, ...patch };
  if (n.kickoff !== null) {
    const d = new Date(n.kickoff);
    if (Number.isNaN(d.getTime())) throw badRequest('Horaire invalide');
    n.kickoff = d.toISOString();
  }
  if (n.status === 'finished' && (n.home_score === null || n.away_score === null)) throw badRequest('Un match terminé doit avoir un score');
  for (const [score, tries, club] of [[n.home_score, n.home_tries, n.home], [n.away_score, n.away_tries, n.away]] as const) {
    if (tries !== null && score !== null && tries * 5 > score) throw badRequest(`${club} : ${tries} essais valent au moins ${tries * 5} points`);
  }
  if (n.status !== 'finished' && n.status !== 'live') Object.assign(n, { home_score: null, away_score: null, home_tries: null, away_tries: null });
  run(
    db,
    `UPDATE real_matches SET kickoff = ?, status = ?, home_score = ?, away_score = ?, home_tries = ?, away_tries = ?, edited = 1, provisional = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
    [n.kickoff, n.status, n.home_score, n.away_score, n.home_tries, n.away_tries, m.id],
  );
  if (n.status === 'finished') computeRealMatch(db, m.id);
  return get<RealMatchRow>(db, 'SELECT * FROM real_matches WHERE id = ?', [m.id])!;
}

const HOUR = 3600_000;
/** Un match décalé de plus de 4 jours par rapport au début de la journée ne compte plus pour elle. */
const WINDOW_MS = 96 * HOUR;

/** Avancement d'une journée réelle : combien de matchs sont terminés, et peut-on calculer les duels ? */
export function roundState(db: Db, gameweek: number, now = Date.now()) {
  const g = get<{ first_kickoff: string }>(db, 'SELECT first_kickoff FROM gameweeks WHERE number = ?', [gameweek]);
  const rows = all<RealMatchRow>(db, 'SELECT * FROM real_matches WHERE gameweek = ? ORDER BY kickoff, id', [gameweek]);
  if (!g || !rows.length) return { total: 0, finished: 0, pending: [] as RealMatchRow[], ready: false, expectedAt: null as string | null };
  const start = new Date(g.first_kickoff).getTime();
  const counted = rows.filter((m) => m.status === 'finished' || (m.status !== 'postponed' && (!m.kickoff || new Date(m.kickoff).getTime() - start < WINDOW_MS)));
  const finished = counted.filter((m) => m.status === 'finished').length;
  const pending = counted.filter((m) => m.status !== 'finished');
  const last = Math.max(start, ...counted.map((m) => (m.kickoff ? new Date(m.kickoff).getTime() : start)));
  // Tout est joué : on laisse 3 h pour les corrections. Il manque un score : on attend au plus 36 h.
  const ready = now >= start && finished > 0 && (pending.length === 0 ? now >= last + 3 * HOUR : now >= last + 36 * HOUR);
  return { total: counted.length, finished, pending, ready, expectedAt: new Date(last + 3 * HOUR).toISOString() };
}
