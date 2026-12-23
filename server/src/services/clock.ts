// L'horloge du jeu : tours de mercato à échéance, compos posées au coup d'envoi.
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest } from '../errors.ts';
import { postSystem } from './feed.ts';
import { type LeagueRow, nowIso, requireOwner } from './leagues.ts';
import { ensureLineups } from './lineups.ts';
import { nextDeadline, resolveRoundUnchecked } from './mercato.ts';

export const CLOCK_HOURS = [0, 1, 6, 12, 24, 48] as const;

/** Le président règle la durée d'un tour (0 = il clôt lui-même). */
export function setMercatoClock(db: Db, userId: number, leagueId: number, hours: number) {
  return tx(db, () => {
    const { league } = requireOwner(db, userId, leagueId);
    if (league.status === 'finished') throw badRequest('La saison est terminée');
    const deadline = nextDeadline(hours);
    run(db, 'UPDATE leagues SET mercato_hours = ?, mercato_deadline = ? WHERE id = ?', [hours, deadline, leagueId]);
    postSystem(
      db,
      leagueId,
      hours ? `⏱️ Le mercato passe à l'horloge : un tour toutes les ${hours} h. Déposez vos enchères avant la fin !` : '✋ Le mercato repasse en manuel : le président clôt les tours.',
    );
    return { hours, deadline };
  });
}

/** Clôt les tours arrivés à échéance. Sans aucune enchère d'un vrai manager, le tour est simplement prolongé. */
export function tickMercato(db: Db, now = Date.now()): number {
  let closed = 0;
  for (const league of all<LeagueRow>(db, "SELECT * FROM leagues WHERE mercato_hours > 0 AND mercato_deadline <= ? AND status <> 'finished'", [new Date(now).toISOString()])) {
    const bids = get<{ n: number }>(
      db,
      "SELECT COUNT(*) AS n FROM mercato_bids b JOIN league_members m ON m.id = b.member_id WHERE b.league_id = ? AND b.round = ? AND b.status = 'pending' AND m.is_bot = 0",
      [league.id, league.mercato_round],
    )!.n;
    if (bids) {
      tx(db, () => resolveRoundUnchecked(db, league));
      closed++;
    } else run(db, 'UPDATE leagues SET mercato_deadline = ? WHERE id = ?', [nextDeadline(league.mercato_hours, league.mercato_deadline, now), league.id]);
  }
  return closed;
}

/** Journées commencées et pas encore calculées : les compos manquantes sont posées. */
export function tickLineups(db: Db): number {
  let n = 0;
  for (const f of all<{ league_id: number; gameweek: number }>(
    db,
    `SELECT DISTINCT f.league_id, f.gameweek FROM league_fixtures f JOIN gameweeks g ON g.number = f.gameweek WHERE f.status = 'scheduled' AND g.first_kickoff <= ?`,
    [nowIso()],
  )) {
    n += ensureLineups(db, f.league_id, f.gameweek);
  }
  return n;
}

export function startClock(db: Db) {
  setInterval(() => {
    for (const job of [tickMercato, tickLineups]) {
      try {
        job(db);
      } catch (e) {
        console.error(`⏱️ Horloge : ${(e as Error).message}`);
      }
    }
  }, 60_000).unref();
}
