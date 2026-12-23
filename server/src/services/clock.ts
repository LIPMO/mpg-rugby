// L'horloge du jeu : tours de mercato à échéance, compos posées au coup d'envoi.
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest } from '../errors.ts';
import { postSystem } from './feed.ts';
import { notifyUser } from './notifications.ts';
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

const REMINDER_MS = 24 * 3_600_000;

/** La veille d'une journée : un rappel par compo pas faite, et un pour les habitués des pronos. */
export function tickReminders(db: Db, now = Date.now()): number {
  const g = get<{ number: number; first_kickoff: string }>(db, 'SELECT number, first_kickoff FROM gameweeks WHERE first_kickoff > ? AND first_kickoff <= ? AND closed_at IS NULL ORDER BY number LIMIT 1', [
    new Date(now).toISOString(),
    new Date(now + REMINDER_MS).toISOString(),
  ]);
  if (!g) return 0;
  const at = new Date(g.first_kickoff).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', hour: '2-digit', minute: '2-digit' });
  let n = 0;
  for (const m of all<{ user_id: number; league_id: number; league: string; opponent: string | null }>(
    db,
    `SELECT m.user_id, m.league_id, l.name AS league, COALESCE(o.team_name, 'un fantôme') AS opponent
       FROM league_fixtures f JOIN leagues l ON l.id = f.league_id JOIN league_members m ON m.id IN (f.home_member_id, f.away_member_id)
       LEFT JOIN league_members o ON o.id = CASE WHEN m.id = f.home_member_id THEN f.away_member_id ELSE f.home_member_id END
      WHERE f.gameweek = ? AND f.status = 'scheduled' AND m.user_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM weekly_lineups w WHERE w.member_id = m.id AND w.gameweek = f.gameweek)
        AND NOT EXISTS (SELECT 1 FROM user_notifications u WHERE u.user_id = m.user_id AND u.kind = 'lineup_reminder' AND u.link = '/league/' || f.league_id || '?tab=lineup&gw=' || f.gameweek)`,
    [g.number],
  )) {
    notifyUser(db, m.user_id, {
      leagueId: m.league_id,
      kind: 'lineup_reminder',
      title: `⏰ Compo de la J${g.number} à valider`,
      body: `${m.league} : tu affrontes ${m.opponent}. Coup d’envoi ${at}. Sans compo, ta dernière équipe est reprise et complétée.`,
      link: `/league/${m.league_id}?tab=lineup&gw=${g.number}`,
    });
    n++;
  }
  const link = `/pronos?round=${g.number}`;
  for (const u of all<{ user_id: number }>(
    db,
    `SELECT DISTINCT p.user_id FROM pronos p JOIN users u ON u.id = p.user_id
      WHERE u.suspended = 0 AND EXISTS (SELECT 1 FROM real_matches WHERE gameweek = ?)
        AND p.user_id NOT IN (SELECT p2.user_id FROM pronos p2 JOIN real_matches r ON r.id = p2.match_id WHERE r.gameweek = ?)
        AND NOT EXISTS (SELECT 1 FROM user_notifications n WHERE n.user_id = p.user_id AND n.kind = 'prono_reminder' AND n.link = ?)`,
    [g.number, g.number, link],
  )) {
    notifyUser(db, u.user_id, { kind: 'prono_reminder', title: `🔮 Tes pronos de la J${g.number} ?`, body: `Premier coup d’envoi ${at} : il est encore temps de jouer.`, link });
    n++;
  }
  return n;
}

export function startClock(db: Db) {
  setInterval(() => {
    for (const job of [tickMercato, tickLineups, tickReminders]) {
      try {
        job(db);
      } catch (e) {
        console.error(`⏱️ Horloge : ${(e as Error).message}`);
      }
    }
  }, 60_000).unref();
}
