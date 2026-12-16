import { generateInviteCode } from '../auth.ts';
import { all, type Db, get, run, tx } from '../db.ts';
import { postSystem } from './feed.ts';
import { badRequest, forbidden, notFound } from '../errors.ts';
import { RULES } from '../rules/constants.ts';
import { roundRobin } from '../rules/fixtures.ts';

export interface LeagueRow {
  id: number;
  name: string;
  invite_code: string;
  owner_id: number | null;
  status: 'mercato' | 'season' | 'finished';
  max_members: number;
  budget: number;
  cards_per_season: number;
  mercato_round: number;
  start_gameweek: number | null;
  created_at: string;
}

export interface MemberRow {
  id: number;
  league_id: number;
  user_id: number | null;
  team_name: string;
  budget_remaining: number;
  joined_at: string;
}

export interface GameweekRow {
  number: number;
  label: string;
  first_kickoff: string;
  closed_at: string | null;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function getGameweek(db: Db, n: number): GameweekRow | undefined {
  return get<GameweekRow>(db, 'SELECT * FROM gameweeks WHERE number = ?', [n]);
}

/** Prochaine journée dont la compo est encore modifiable (coup d'envoi dans le futur). */
export function nextOpenGameweek(db: Db): GameweekRow | undefined {
  return get<GameweekRow>(db, 'SELECT * FROM gameweeks WHERE first_kickoff > ? ORDER BY number LIMIT 1', [nowIso()]);
}

export function isLocked(gw: GameweekRow): boolean {
  return new Date(gw.first_kickoff).getTime() <= Date.now();
}

/** Récupère la ligue + le membre courant ; lève 403 si l'utilisateur n'en fait pas partie. */
export function requireMembership(db: Db, userId: number, leagueId: number): { league: LeagueRow; member: MemberRow } {
  const league = get<LeagueRow>(db, 'SELECT * FROM leagues WHERE id = ?', [leagueId]);
  if (!league) throw notFound('Ligue introuvable');
  const member = get<MemberRow>(db, 'SELECT * FROM league_members WHERE league_id = ? AND user_id = ?', [leagueId, userId]);
  if (!member) throw forbidden("Tu ne fais pas partie de cette ligue");
  return { league, member };
}

export function requireOwner(db: Db, userId: number, leagueId: number) {
  const ctx = requireMembership(db, userId, leagueId);
  if (ctx.league.owner_id !== userId) throw forbidden('Seul le président de la ligue peut faire ça');
  return ctx;
}

export function listMyLeagues(db: Db, userId: number) {
  const rows = all<LeagueRow & { team_name: string; member_count: number; member_id: number }>(
    db,
    `SELECT l.*, m.team_name, m.id AS member_id,
            (SELECT COUNT(*) FROM league_members x WHERE x.league_id = l.id) AS member_count
       FROM leagues l JOIN league_members m ON m.league_id = l.id
      WHERE m.user_id = ? ORDER BY l.created_at DESC`,
    [userId],
  );
  const now = nowIso();
  return rows.map((l) => {
    // Prochain match de mon équipe (saison en cours) et état de ma compo
    const next = l.status === 'season'
      ? get<{ gameweek: number; first_kickoff: string; opponent: string | null }>(
          db,
          `SELECT f.gameweek, g.first_kickoff,
                  (SELECT team_name FROM league_members o WHERE o.id = CASE WHEN f.home_member_id = ? THEN f.away_member_id ELSE f.home_member_id END) AS opponent
             FROM league_fixtures f JOIN gameweeks g ON g.number = f.gameweek
            WHERE f.league_id = ? AND f.status = 'scheduled' AND g.first_kickoff > ? AND (f.home_member_id = ? OR f.away_member_id = ?)
            ORDER BY f.gameweek LIMIT 1`,
          [l.member_id, l.id, now, l.member_id, l.member_id],
        )
      : undefined;
    const lineupSaved = next
      ? !!get(db, 'SELECT 1 FROM weekly_lineups WHERE member_id = ? AND gameweek = ?', [l.member_id, next.gameweek])
      : false;
    const pendingBids = get<{ n: number }>(
      db,
      "SELECT COUNT(*) AS n FROM mercato_bids WHERE member_id = ? AND round = ? AND status = 'pending'",
      [l.member_id, l.mercato_round],
    )!.n;
    const lastMessage = get<{ id: number | null }>(db, 'SELECT MAX(id) AS id FROM league_messages WHERE league_id = ?', [l.id])!.id ?? 0;
    const rank = l.status === 'mercato' ? null : standings(db, l.id).findIndex((r) => r.member_id === l.member_id) + 1 || null;
    return {
      ...l,
      next_match: next ? { ...next, lineup_saved: lineupSaved, opponent: next.opponent ?? 'Équipe supprimée' } : null,
      pending_bids: pendingBids,
      last_message_id: lastMessage,
      rank,
    };
  });
}

export function createLeague(db: Db, userId: number, name: string, teamName: string): LeagueRow {
  return tx(db, () => {
    let code = generateInviteCode();
    while (get(db, 'SELECT 1 FROM leagues WHERE invite_code = ?', [code])) code = generateInviteCode();
    const { lastId } = run(
      db,
      'INSERT INTO leagues (name, invite_code, owner_id, max_members, budget, cards_per_season) VALUES (?, ?, ?, ?, ?, ?)',
      [name, code, userId, RULES.DEFAULT_MAX_MEMBERS, RULES.DEFAULT_BUDGET, RULES.DEFAULT_CARDS_PER_SEASON],
    );
    run(db, 'INSERT INTO league_members (league_id, user_id, team_name, budget_remaining) VALUES (?, ?, ?, ?)', [
      lastId, userId, teamName, RULES.DEFAULT_BUDGET,
    ]);
    postSystem(db, lastId, `🏟️ Bienvenue au Comptoir de « ${name} » ! Partage le code d'invitation à tes potes (onglet 👥 Ligue).`);
    return get<LeagueRow>(db, 'SELECT * FROM leagues WHERE id = ?', [lastId])!;
  });
}

export function joinLeague(db: Db, userId: number, inviteCode: string, teamName: string): LeagueRow {
  return tx(db, () => {
    const league = get<LeagueRow>(db, 'SELECT * FROM leagues WHERE invite_code = ?', [inviteCode.trim().toUpperCase()]);
    if (!league) throw notFound("Code d'invitation inconnu");
    if (league.status !== 'mercato') throw badRequest('La saison de cette ligue a déjà commencé');
    if (get(db, 'SELECT 1 FROM league_members WHERE league_id = ? AND user_id = ?', [league.id, userId])) {
      throw badRequest('Tu es déjà dans cette ligue');
    }
    const { n } = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_members WHERE league_id = ?', [league.id])!;
    if (n >= league.max_members) throw badRequest(`Ligue complète (${league.max_members} managers maximum)`);
    run(db, 'INSERT INTO league_members (league_id, user_id, team_name, budget_remaining) VALUES (?, ?, ?, ?)', [
      league.id, userId, teamName, league.budget,
    ]);
    postSystem(db, league.id, `👋 ${teamName} débarque dans la ligue (${n + 1}/${league.max_members}).`);
    return league;
  });
}

export interface StandingRow {
  member_id: number;
  team_name: string;
  username: string | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points_for: number;
  points_against: number;
  tries_for: number;
  bonus: number;
  table_points: number;
}

export function standings(db: Db, leagueId: number): StandingRow[] {
  const members = all<{ id: number; team_name: string; username: string | null }>(
    db,
    `SELECT m.id, m.team_name, u.username FROM league_members m LEFT JOIN users u ON u.id = m.user_id WHERE m.league_id = ?`,
    [leagueId],
  );
  const table = new Map<number, StandingRow>();
  for (const m of members) {
    table.set(m.id, {
      member_id: m.id, team_name: m.team_name, username: m.username,
      played: 0, won: 0, drawn: 0, lost: 0, points_for: 0, points_against: 0, tries_for: 0, bonus: 0, table_points: 0,
    });
  }
  const fixtures = all<{
    home_member_id: number | null; away_member_id: number | null; home_score: number; away_score: number;
    home_tries: number; away_tries: number; home_points: number; away_points: number;
  }>(db, "SELECT * FROM league_fixtures WHERE league_id = ? AND status = 'played'", [leagueId]);
  for (const f of fixtures) {
    const sides: [number | null, number, number, number, number, number][] = [
      [f.home_member_id, f.home_score, f.away_score, f.home_tries, f.home_points, f.away_points],
      [f.away_member_id, f.away_score, f.home_score, f.away_tries, f.away_points, f.home_points],
    ];
    for (const [id, pf, pa, tries, pts] of sides) {
      const row = id ? table.get(id) : undefined;
      if (!row) continue;
      row.played++;
      row.points_for += pf;
      row.points_against += pa;
      row.tries_for += tries;
      row.table_points += pts;
      if (pf > pa) {
        row.won++;
        row.bonus += pts - RULES.WIN_POINTS;
      } else if (pf === pa) {
        row.drawn++;
      } else {
        row.lost++;
        row.bonus += pts - RULES.LOSS_POINTS;
      }
    }
  }
  return [...table.values()].sort(
    (a, b) =>
      b.table_points - a.table_points ||
      b.points_for - b.points_against - (a.points_for - a.points_against) ||
      b.points_for - a.points_for ||
      a.team_name.localeCompare(b.team_name),
  );
}

export function leagueDetail(db: Db, userId: number, leagueId: number) {
  const { league, member } = requireMembership(db, userId, leagueId);
  const members = all<{ id: number; team_name: string; username: string | null; roster_size: number; is_owner: number }>(
    db,
    `SELECT m.id, m.team_name, u.username,
            (SELECT COUNT(*) FROM league_rosters r WHERE r.member_id = m.id) AS roster_size,
            (m.user_id IS NOT NULL AND m.user_id = l.owner_id) AS is_owner
       FROM league_members m JOIN leagues l ON l.id = m.league_id LEFT JOIN users u ON u.id = m.user_id
      WHERE m.league_id = ? ORDER BY m.joined_at`,
    [leagueId],
  );
  const lastRound = league.start_gameweek
    ? get<{ r: number }>(db, 'SELECT MAX(round) AS r FROM league_fixtures WHERE league_id = ?', [leagueId])!.r
    : null;
  return {
    league: { ...league, is_owner: league.owner_id === userId, total_rounds: lastRound },
    me: member,
    members,
    standings: standings(db, leagueId),
    nextGameweek: nextOpenGameweek(db) ?? null,
    pendingGameweeks: pendingGameweeks(db, leagueId),
    lastMessageId: get<{ id: number | null }>(db, 'SELECT MAX(id) AS id FROM league_messages WHERE league_id = ?', [leagueId])!.id ?? 0,
  };
}

/** Journées dont le coup d'envoi est passé mais pas encore calculées pour cette ligue. */
export function pendingGameweeks(db: Db, leagueId: number): number[] {
  return all<{ gameweek: number }>(
    db,
    `SELECT DISTINCT f.gameweek FROM league_fixtures f JOIN gameweeks g ON g.number = f.gameweek
      WHERE f.league_id = ? AND f.status = 'scheduled' AND g.first_kickoff <= ? ORDER BY f.gameweek`,
    [leagueId, nowIso()],
  ).map((r) => r.gameweek);
}

export function startSeason(db: Db, userId: number, leagueId: number) {
  return tx(db, () => {
    const { league } = requireOwner(db, userId, leagueId);
    if (league.status !== 'mercato') throw badRequest('La saison a déjà commencé');
    const memberIds = all<{ id: number }>(db, 'SELECT id FROM league_members WHERE league_id = ? ORDER BY joined_at', [leagueId]).map((m) => m.id);
    if (memberIds.length < 2 || memberIds.length % 2 !== 0) {
      throw badRequest(`Il faut un nombre pair de managers (2, 4, 6 ou 8). Actuellement : ${memberIds.length}.`);
    }
    const first = nextOpenGameweek(db);
    if (!first) throw badRequest("Aucune journée à venir n'est programmée (voir /admin)");
    const pairings = roundRobin(memberIds);
    const rounds = Math.max(...pairings.map((p) => p.round));
    const available = all<{ number: number }>(db, 'SELECT number FROM gameweeks WHERE number >= ? ORDER BY number LIMIT ?', [first.number, rounds]).map((g) => g.number);
    if (available.length < rounds) {
      throw badRequest(`Pas assez de journées programmées : il en faut ${rounds} à partir de la journée ${first.number}.`);
    }
    for (const p of pairings) {
      run(db, 'INSERT INTO league_fixtures (league_id, round, gameweek, home_member_id, away_member_id) VALUES (?, ?, ?, ?, ?)', [
        leagueId, p.round, available[p.round - 1], p.home, p.away,
      ]);
    }
    // Les enchères non résolues sont annulées au lancement.
    run(db, "UPDATE mercato_bids SET status = 'lost' WHERE league_id = ? AND status = 'pending'", [leagueId]);
    run(db, "UPDATE leagues SET status = 'season', start_gameweek = ?, mercato_round = mercato_round + 1 WHERE id = ?", [first.number, leagueId]);
    postSystem(db, leagueId, `🚀 Coup d'envoi de la saison ! ${rounds} journées de duels aller-retour, la 1re se joue en J${first.number}. Pensez à valider vos compos !`);
    return { startGameweek: first.number, rounds };
  });
}

export function listFixtures(db: Db, userId: number, leagueId: number) {
  requireMembership(db, userId, leagueId);
  return all(
    db,
    `SELECT f.id, f.round, f.gameweek, f.status, f.home_member_id, f.away_member_id,
            f.home_score, f.away_score, f.home_tries, f.away_tries, f.home_points, f.away_points,
            COALESCE(h.team_name, 'Équipe supprimée') AS home_team, COALESCE(a.team_name, 'Équipe supprimée') AS away_team,
            g.first_kickoff
       FROM league_fixtures f
       JOIN gameweeks g ON g.number = f.gameweek
       LEFT JOIN league_members h ON h.id = f.home_member_id
       LEFT JOIN league_members a ON a.id = f.away_member_id
      WHERE f.league_id = ? ORDER BY f.round, f.id`,
    [leagueId],
  );
}
