// Mise à jour automatique du Top 14 : effectifs, calendrier, scores, notes et clôture des journées.
import { all, type Db, get, run } from '../db.ts';
import { config } from '../config.ts';
import { closeGameweekAllLeagues } from '../services/gameweeks.ts';
import { postSystem } from '../services/feed.ts';
import { journal, SYSTEM } from '../services/journal.ts';
import { getSetting } from '../services/adminConsole.ts';
import { autoPhotoFill, photoFillStatus } from '../services/photoFill.ts';
import { computeRealMatch, roundState } from '../services/realStats.ts';
import { applyMatches, applySquads, blockingLeagues, canSwitchCalendar, fetchRounds, fetchSquads, mergeResults, ROUNDS, type SeasonData, snapshot } from './season.ts';

const HOUR = 3600_000;

export const top14Enabled = () => config.top14Auto && !process.env.NODE_TEST_CONTEXT;
/** Joueurs retirés ou remplacés par l'admin : la mise à jour automatique des effectifs attend qu'il recharge le Top 14. */
const paused = (db: Db) => !!getSetting<boolean>(db, 'top14.paused');

const state = {
  running: false,
  lastSquads: null as string | null,
  lastScores: null as string | null,
  lastError: null as { at: string; message: string } | null,
};

function fail(what: string, e: unknown) {
  const message = `${what} : ${(e as Error).message}`;
  if (state.lastError?.message !== message) console.error(`🏉 ${message}`);
  state.lastError = { at: new Date().toISOString(), message };
}

/** Enregistre des données de saison et calcule les notes des matchs terminés qui n'en ont pas. */
export function applySeason(db: Db, data: Pick<SeasonData, 'players' | 'matches'>, clubs: string[]) {
  const squads = data.players.length ? applySquads(db, data.players, clubs) : null;
  if (squads?.refundedLeagues.length) {
    for (const id of squads.refundedLeagues) postSystem(db, id, '🏉 Les vrais joueurs du Top 14 sont arrivés ! Les joueurs de démonstration ont été retirés et tes mises remboursées : le mercato repart de zéro.', `top14:${id}`);
  }
  const firstTime = !get(db, 'SELECT 1 FROM real_matches LIMIT 1');
  const matches = applyMatches(db, data.matches);
  // Première installation : les journées déjà jouées servent d'historique, elles ne comptent pour aucune ligue.
  if (firstTime && matches.rounds) {
    run(
      db,
      `UPDATE gameweeks SET closed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE closed_at IS NULL AND number IN (SELECT gameweek FROM real_matches GROUP BY gameweek HAVING SUM(status = 'finished') = COUNT(*))
         AND number NOT IN (SELECT gameweek FROM league_fixtures WHERE status = 'scheduled')`,
    );
    run(db, 'DELETE FROM gameweeks WHERE number > ? AND number NOT IN (SELECT gameweek FROM league_fixtures)', [ROUNDS]);
  }
  let rated = 0;
  for (const m of all<{ id: number }>(db, "SELECT id FROM real_matches WHERE status = 'finished' AND stats_source IS NULL ORDER BY gameweek, id")) rated += computeRealMatch(db, m.id) > 0 ? 1 : 0;
  // Score ou essais corrigés avant la clôture : les estimations du match sont refaites.
  for (const id of matches.finished) {
    const m = get<{ stats_source: string | null; closed_at: string | null }>(db, 'SELECT r.stats_source, g.closed_at FROM real_matches r JOIN gameweeks g ON g.number = r.gameweek WHERE r.id = ?', [id]);
    if (m?.stats_source === 'moteur' && !m.closed_at) computeRealMatch(db, id);
  }
  return { squads, matches, rated };
}

/** Au démarrage : vrais joueurs et vrai calendrier dès la première seconde, à partir de la photo embarquée. */
export function bootTop14(db: Db): string | null {
  if (paused(db)) return 'mise à jour des effectifs en pause (joueurs remplacés dans /admin)';
  if (get(db, "SELECT 1 FROM real_players WHERE source = 'wikipedia' LIMIT 1") && get(db, 'SELECT 1 FROM real_matches LIMIT 1')) return null;
  if (blockingLeagues(db)) return 'Des ligues jouent encore avec les joueurs de démonstration : les vrais joueurs arriveront à la fin de leur saison (ou depuis /admin).';
  const data = snapshot();
  const r = applySeason(db, data, [...new Set(data.players.map((p) => p.club))]);
  journal(db, { type: 'joueurs', actor: SYSTEM, action: 'Vrais effectifs du Top 14 chargés', target: `${r.squads?.added ?? 0} joueurs`, details: { retirés: r.squads?.demoRemoved ?? 0, matchs: data.matches.length } });
  return `${r.squads?.added ?? 0} vrais joueurs, ${data.matches.length} matchs, ${r.rated} matchs notés`;
}

/** Journées terminées : calcule les duels de toutes les ligues. */
export function closeReadyRounds(db: Db, now = Date.now()): number[] {
  const done: number[] = [];
  for (const g of all<{ number: number }>(db, 'SELECT number FROM gameweeks WHERE closed_at IS NULL AND first_kickoff <= ? AND number IN (SELECT gameweek FROM real_matches) ORDER BY number', [new Date(now).toISOString()])) {
    if (!roundState(db, g.number, now).ready) continue;
    try {
      closeGameweekAllLeagues(db, g.number);
      done.push(g.number);
    } catch (e) {
      fail(`journée ${g.number}`, e);
    }
  }
  return done;
}

/** Journées à surveiller : celle en cours (ou la dernière), et les deux suivantes pour les horaires. */
function watchedRounds(db: Db): number[] {
  const open = get<{ n: number }>(db, 'SELECT MIN(gameweek) AS n FROM real_matches WHERE status <> ? AND gameweek IN (SELECT number FROM gameweeks WHERE closed_at IS NULL)', ['finished'])?.n ?? ROUNDS;
  return [open - 1, open, open + 1, open + 2].filter((r) => r >= 1 && r <= ROUNDS);
}

/** Toute la fin de saison : les horaires sont fixés au fil des semaines. */
const comingRounds = (db: Db) =>
  all<{ number: number }>(db, 'SELECT number FROM gameweeks WHERE closed_at IS NULL AND number IN (SELECT gameweek FROM real_matches) ORDER BY number').map((g) => g.number);

export async function syncSquads(db: Db) {
  const { players, results, clubs } = await fetchSquads();
  if (!clubs.length) throw new Error('aucun effectif lisible');
  const known = all<{ gameweek: number; home: string; away: string; kickoff: string | null }>(db, 'SELECT gameweek, home, away, kickoff FROM real_matches');
  const matches = mergeResults(
    known.map((m) => ({ round: m.gameweek, home: m.home, away: m.away, kickoff: m.kickoff, status: 'scheduled' as const, homeScore: null, awayScore: null, homeTries: null, awayTries: null })),
    results,
  ).filter((m) => m.status === 'finished');
  const r = applySeason(db, { players, matches }, clubs);
  state.lastSquads = new Date().toISOString();
  if (r.squads && (r.squads.added || r.squads.moved || r.squads.retired)) {
    journal(db, { type: 'joueurs', actor: SYSTEM, action: 'Effectifs du Top 14 mis à jour', details: { ajoutés: r.squads.added, transferts: r.squads.moved, retirés: r.squads.retired, clubs: clubs.length } });
  }
  return { ...r, clubs: clubs.length, players: players.length };
}

export async function syncScores(db: Db, rounds = watchedRounds(db)) {
  if (!canSwitchCalendar(db)) return null;
  const r = applySeason(db, { players: [], matches: await fetchRounds(rounds) }, []);
  state.lastScores = new Date().toISOString();
  return r;
}

/** Journées dont un match vient de finir (ou devrait être fini) sans que son score soit connu. */
function liveRounds(db: Db, now = Date.now()): number[] {
  return all<{ gameweek: number }>(
    db,
    "SELECT DISTINCT gameweek FROM real_matches WHERE status IN ('scheduled','live') AND kickoff <= ? AND kickoff >= ? ORDER BY gameweek",
    [new Date(now - 1.6 * HOUR).toISOString(), new Date(now - 40 * HOUR).toISOString()],
  ).map((r) => r.gameweek);
}

/** Journée terminée dont on ne connaît pas encore les essais : on relit la page des résultats avant de calculer. */
function triesMissing(db: Db): boolean {
  return !!get(
    db,
    `SELECT 1 FROM real_matches r JOIN gameweeks g ON g.number = r.gameweek
      WHERE g.closed_at IS NULL AND r.status = 'finished' AND (r.home_tries IS NULL OR r.away_tries IS NULL) LIMIT 1`,
  );
}

export function syncStatus(db: Db) {
  const n = (sql: string) => get<{ n: number }>(db, sql)!.n;
  return {
    enabled: top14Enabled(),
    paused: paused(db),
    ...state,
    photos: photoFillStatus(db),
    players: n("SELECT COUNT(*) AS n FROM real_players WHERE source = 'wikipedia' AND active = 1"),
    withPhoto: n("SELECT COUNT(*) AS n FROM real_players WHERE source = 'wikipedia' AND active = 1 AND photo_file IS NOT NULL"),
    demoPlayers: n('SELECT COUNT(*) AS n FROM real_players WHERE source IS NULL AND active = 1'),
    matches: n('SELECT COUNT(*) AS n FROM real_matches'),
    finished: n("SELECT COUNT(*) AS n FROM real_matches WHERE status = 'finished'"),
    blockingLeagues: blockingLeagues(db),
  };
}

/** Tout, tout de suite (bouton de la page admin). */
export async function syncAll(db: Db) {
  if (state.running || !top14Enabled()) return { busy: state.running };
  state.running = true;
  try {
    const out: Record<string, unknown> = {};
    for (const [name, job] of [['effectifs', () => (paused(db) ? null : syncSquads(db))], ['scores', () => syncScores(db)]] as const) {
      try {
        out[name] = await job();
        if (state.lastError?.message.startsWith(name)) state.lastError = null;
      } catch (e) {
        fail(name, e);
        out[name] = { error: (e as Error).message };
      }
    }
    out.closed = closeReadyRounds(db);
    if (!paused(db)) void autoPhotoFill(db).catch((e) => fail('photos', e));
    return out;
  } finally {
    state.running = false;
  }
}

/** Tâches de fond : scores toutes les 10 min pendant les matchs (sinon toutes les 6 h), effectifs deux fois par jour, calendrier complet une fois par jour. */
export function startTop14Sync(db: Db) {
  let nextScores = Date.now() + 20_000;
  let nextLive = 0;
  let nextSquads = Date.now() + 60_000;
  let nextPhotos = Date.now() + 90_000;
  let nextCalendar = Date.now() + 120_000;
  const tick = async () => {
    if (state.running) return;
    state.running = true;
    try {
      const now = Date.now();
      const live = liveRounds(db);
      if (live.length && now >= nextLive) {
        nextLive = now + 10 * 60_000;
        await syncScores(db, live).catch((e) => fail('scores', e));
      }
      if (now >= nextScores) {
        nextScores = now + 6 * HOUR;
        await syncScores(db).catch((e) => fail('scores', e));
      }
      if (now >= nextCalendar && !live.length) {
        nextCalendar = now + 24 * HOUR;
        await syncScores(db, comingRounds(db)).catch((e) => fail('calendrier', e));
      }
      if (triesMissing(db) && nextSquads > now + HOUR && (!state.lastSquads || now - new Date(state.lastSquads).getTime() > 1.5 * HOUR)) nextSquads = now;
      if (now >= nextSquads && !paused(db)) {
        nextSquads = now + 12 * HOUR;
        await syncSquads(db).catch((e) => fail('effectifs', e));
      }
      for (const n of closeReadyRounds(db)) console.log(`⏰ Journée ${n} calculée automatiquement`);
      if (now >= nextPhotos && !paused(db)) {
        nextPhotos = now + HOUR;
        void autoPhotoFill(db).catch((e) => fail('photos', e));
      }
    } catch (e) {
      fail('synchronisation', e);
    } finally {
      state.running = false;
    }
  };
  setInterval(() => void tick(), 60_000).unref();
}
