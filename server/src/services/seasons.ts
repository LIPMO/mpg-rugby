// Saisons : archivage du classement final (palmarès) et remise à zéro de la ligue pour une nouvelle saison.
// Ne touche ni aux comptes, ni aux messages du Comptoir (seules leurs références internes sont archivées).
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest } from '../errors.ts';
import { postSystem } from './feed.ts';
import { requireMembership, requireOwner, standings, type StandingRow } from './leagues.ts';
import { computeLeaders, computeRecords, playedFixtures } from './stats.ts';

interface ArchiveRow {
  id: number;
  league_id: number;
  season: number;
  champion_member_id: number | null;
  champion_team: string | null;
  champion_username: string | null;
  champion_points: number | null;
  start_gameweek: number | null;
  end_gameweek: number | null;
  standings: string;
  leaders: string;
  records: string;
  archived_at: string;
}

/** Numéro de la saison en cours (1 + nombre de saisons archivées). */
export function currentSeason(db: Db, leagueId: number): number {
  return get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM season_archive WHERE league_id = ?', [leagueId])!.n + 1;
}

function tableExists(db: Db, name: string): boolean {
  return !!get(db, "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", [name]);
}

/**
 * Président : clôt la saison terminée et prépare la suivante.
 * Tout se fait dans UNE transaction : en cas d'erreur, rien n'est modifié.
 */
export function startNewSeason(db: Db, userId: number, leagueId: number) {
  return tx(db, () => {
    const { league } = requireOwner(db, userId, leagueId);
    if (league.status !== 'finished') throw badRequest('La saison doit être terminée pour en lancer une nouvelle');
    const season = currentSeason(db, leagueId);
    const fixtures = playedFixtures(db, leagueId);
    const table: StandingRow[] = standings(db, leagueId);
    const champion = table[0] ?? null;
    const gws = fixtures.map((f) => f.gameweek);

    // 1. Archive (palmarès)
    run(
      db,
      `INSERT INTO season_archive (league_id, season, champion_member_id, champion_team, champion_username, champion_points,
                                   start_gameweek, end_gameweek, standings, leaders, records)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        leagueId, season, champion?.member_id ?? null, champion?.team_name ?? null, champion?.username ?? null, champion?.table_points ?? null,
        gws.length ? Math.min(...gws) : league.start_gameweek, gws.length ? Math.max(...gws) : null,
        JSON.stringify(table.map((s, i) => ({ rank: i + 1, ...s }))),
        JSON.stringify(computeLeaders(fixtures, 3)),
        JSON.stringify(computeRecords(fixtures)),
      ],
    );

    // 2. Remise à zéro sportive de la ligue
    if (tableExists(db, 'trade_offers')) {
      run(db, "UPDATE trade_offers SET status = 'cancelled', resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE league_id = ? AND status = 'pending'", [leagueId]);
    }
    run(db, 'DELETE FROM weekly_lineups WHERE league_id = ?', [leagueId]);
    run(db, 'DELETE FROM league_fixtures WHERE league_id = ?', [leagueId]);
    run(db, 'DELETE FROM mercato_bids WHERE league_id = ?', [leagueId]);
    run(db, 'DELETE FROM league_rosters WHERE league_id = ?', [leagueId]);
    // Équipes dont le compte a été supprimé : elles ne rejouent pas (le palmarès garde leur nom).
    const removed = run(db, 'DELETE FROM league_members WHERE league_id = ? AND user_id IS NULL AND is_bot = 0', [leagueId]).changes;
    run(db, 'UPDATE league_members SET budget_remaining = ? WHERE league_id = ?', [league.budget, leagueId]);
    run(db, "UPDATE leagues SET status = 'mercato', start_gameweek = NULL, mercato_round = mercato_round + 1 WHERE id = ?", [leagueId]);

    // 3. Les messages automatiques « uniques » (résultats de journée, champion…) de la saison passée sont conservés :
    //    on préfixe leur référence pour que ceux de la nouvelle saison ne les écrasent pas.
    run(
      db,
      `UPDATE league_messages SET ref = ? || ref WHERE league_id = ? AND ref IS NOT NULL AND ref NOT GLOB 'saison[0-9]*:*'`,
      [`saison${season}:`, leagueId],
    );
    postSystem(
      db,
      leagueId,
      `🔁 Nouvelle saison ! La saison ${season} entre au palmarès` +
        (champion ? ` (champion : ${champion.team_name} 🏆)` : '') +
        `. Effectifs et budgets remis à zéro : direction le mercato pour la saison ${season + 1} !`,
    );
    return { archivedSeason: season, season: season + 1, champion: champion?.team_name ?? null, removedTeams: removed };
  });
}

/** Palmarès / Temple de la renommée d'une ligue. */
export function seasonHistory(db: Db, userId: number, leagueId: number) {
  const { league } = requireMembership(db, userId, leagueId);
  const rows = all<ArchiveRow>(db, 'SELECT * FROM season_archive WHERE league_id = ? ORDER BY season DESC', [leagueId]);
  const seasons = rows.map((r) => ({
    season: r.season,
    champion: r.champion_team ? { memberId: r.champion_member_id, team: r.champion_team, username: r.champion_username, points: r.champion_points } : null,
    startGameweek: r.start_gameweek,
    endGameweek: r.end_gameweek,
    archivedAt: r.archived_at,
    standings: JSON.parse(r.standings) as (StandingRow & { rank: number })[],
    leaders: JSON.parse(r.leaders) as ReturnType<typeof computeLeaders>,
    records: JSON.parse(r.records) as ReturnType<typeof computeRecords>,
  }));
  // Temple de la renommée : titres par manager (nom d'utilisateur, sinon nom d'équipe).
  const fame = new Map<string, { name: string; username: string | null; teams: string[]; titles: number; seasons: number[] }>();
  for (const s of seasons) {
    if (!s.champion) continue;
    const key = s.champion.username ? `u:${s.champion.username.toLowerCase()}` : `t:${s.champion.team}`;
    const e = fame.get(key) ?? { name: s.champion.username ?? s.champion.team, username: s.champion.username, teams: [], titles: 0, seasons: [] };
    e.titles++;
    e.seasons.push(s.season);
    if (!e.teams.includes(s.champion.team)) e.teams.push(s.champion.team);
    fame.set(key, e);
  }
  return {
    currentSeason: rows.length + 1,
    canStartNewSeason: league.status === 'finished' && league.owner_id === userId,
    seasons,
    hallOfFame: [...fame.values()].sort((a, b) => b.titles - a.titles || Math.min(...a.seasons) - Math.min(...b.seasons)),
  };
}
