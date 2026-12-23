// Clôture d'une journée (« close-gameweek ») : calcule tous les matchs d'une ligue pour une journée.
// Idempotent : on peut relancer après correction des statistiques.
import { all, type Db, get, run, tx } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import type { Position } from '../rules/constants.ts';
import { computeMatch, type MatchResult, type PlayerInfo, type PlayerStats } from '../rules/scoring.ts';
import { postSystem } from './feed.ts';
import { journal, SYSTEM } from './journal.ts';
import { getGameweek, isLocked, requireMembership, requireOwner, standings } from './leagues.ts';
import { effectiveLineup } from './lineups.ts';
import { notifyGameweekResults } from './inbox.ts';
import { awardBadges } from './badges.ts';
import { photoMap } from './photos.ts';
import { roundState } from './realStats.ts';

function loadPlayers(db: Db): Map<number, PlayerInfo> {
  const rows = all<{ id: number; first_name: string; last_name: string; position: Position }>(db, 'SELECT id, first_name, last_name, position FROM real_players');
  return new Map(rows.map((r) => [r.id, { id: r.id, name: `${r.first_name} ${r.last_name}`, position: r.position }]));
}

function loadStats(db: Db, gameweek: number): Map<number, PlayerStats> {
  const rows = all<{ player_id: number; minutes: number; rating: number; tries: number; conversions: number; penalties: number; drop_goals: number }>(
    db,
    'SELECT * FROM real_match_stats WHERE gameweek = ?',
    [gameweek],
  );
  return new Map(
    rows.map((r) => [r.player_id, { minutes: r.minutes, rating: r.rating, tries: r.tries, conversions: r.conversions, penalties: r.penalties, dropGoals: r.drop_goals }]),
  );
}

export function closeGameweekForLeague(db: Db, leagueId: number, gameweek: number) {
  const gw = getGameweek(db, gameweek);
  if (!gw) throw notFound('Journée introuvable');
  if (!isLocked(gw)) throw badRequest('La journée n’a pas encore commencé');
  const statsCount = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_match_stats WHERE gameweek = ?', [gameweek])!.n;
  if (statsCount === 0) throw badRequest(`Aucune statistique saisie pour la journée ${gameweek}`);

  const players = loadPlayers(db);
  const stats = loadStats(db, gameweek);
  const fixtures = all<{ id: number; home_member_id: number | null; away_member_id: number | null }>(
    db,
    'SELECT id, home_member_id, away_member_id FROM league_fixtures WHERE league_id = ? AND gameweek = ?',
    [leagueId, gameweek],
  );

  return tx(db, () => {
    const lines: string[] = [];
    let mvp: { name: string; team: string; points: number; rating: number } | null = null;
    const teamName = (memberId: number | null) =>
      (memberId && get<{ team_name: string }>(db, 'SELECT team_name FROM league_members WHERE id = ?', [memberId])?.team_name) || 'Équipe supprimée';
    for (const f of fixtures) {
      const home = f.home_member_id ? effectiveLineup(db, f.home_member_id, gameweek) : { slots: {}, card: null, inherited: false };
      const away = f.away_member_id ? effectiveLineup(db, f.away_member_id, gameweek) : { slots: {}, card: null, inherited: false };
      const result = computeMatch({ slots: home.slots, card: home.card }, { slots: away.slots, card: away.card }, players, stats);
      run(
        db,
        `UPDATE league_fixtures SET status = 'played', home_score = ?, away_score = ?, home_tries = ?, away_tries = ?,
           home_points = ?, away_points = ?, details = ?, played_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
        [result.home.score, result.away.score, result.home.tries, result.away.tries, result.homeTablePoints, result.awayTablePoints, JSON.stringify(result), f.id],
      );
      const [hn, an] = [teamName(f.home_member_id), teamName(f.away_member_id)];
      lines.push(`• ${hn} ${result.home.score} – ${result.away.score} ${an}`);
      for (const [side, team] of [[result.home, hn], [result.away, an]] as const) {
        for (const p of side.players) {
          if (!p.played || p.slot > 15) continue;
          const r = p.rating ?? 0;
          if (!mvp || p.points > mvp.points || (p.points === mvp.points && r > mvp.rating)) mvp = { name: p.name, team, points: p.points, rating: r };
        }
      }
      // Statut des cartes : jouée (consommée) ou annulée (remboursée).
      for (const [memberId, side] of [[f.home_member_id, home], [f.away_member_id, away]] as const) {
        if (!memberId || !side.card || side.inherited) continue;
        run(db, 'UPDATE weekly_lineups SET card_status = ? WHERE member_id = ? AND gameweek = ?', [
          result.home.cardCancelled ? 'cancelled' : 'played', memberId, gameweek,
        ]);
      }
    }
    const remaining = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM league_fixtures WHERE league_id = ? AND status = 'scheduled'", [leagueId])!.n;
    if (remaining === 0) run(db, "UPDATE leagues SET status = 'finished' WHERE id = ?", [leagueId]);
    const best = mvp as { name: string; team: string; points: number; rating: number } | null;
    postSystem(
      db,
      leagueId,
      `🏉 Résultats de la J${gameweek} :\n${lines.join('\n')}` +
        (best ? `\n⭐ Homme de la journée : ${best.name} (${best.team}) — ${best.points} pts, note ${best.rating.toFixed(1)}` : ''),
      `gw:${gameweek}`,
    );
    if (remaining === 0) {
      const champ = standings(db, leagueId)[0];
      if (champ) postSystem(db, leagueId, `🏆 Saison terminée ! ${champ.team_name} soulève le Brémus avec ${champ.table_points} points. Tournée générale !`, 'champion');
    }
    notifyGameweekResults(db, leagueId, gameweek);
    awardBadges(db, leagueId); // succès débloqués (annoncés au Comptoir)
    journal(db, { type: 'journee', actor: SYSTEM, action: `Journée ${gameweek} clôturée`, target: `ligue #${leagueId}`, details: { matchs: fixtures.length, saisonTerminée: remaining === 0 } });
    return { leagueId, gameweek, fixtures: fixtures.length, seasonFinished: remaining === 0 };
  });
}

/** Admin : clôture la journée pour toutes les ligues concernées. */
export function closeGameweekAllLeagues(db: Db, gameweek: number) {
  const leagues = all<{ league_id: number }>(db, 'SELECT DISTINCT league_id FROM league_fixtures WHERE gameweek = ?', [gameweek]);
  const results = leagues.map((l) => closeGameweekForLeague(db, l.league_id, gameweek));
  run(db, "UPDATE gameweeks SET closed_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE number = ?", [gameweek]);
  return results;
}

/** Président de ligue : calcule une journée pour sa ligue (pratique pendant la bêta). */
export function closeGameweekAsOwner(db: Db, userId: number, leagueId: number, gameweek: number) {
  requireOwner(db, userId, leagueId);
  const left = roundState(db, gameweek).pending.length;
  if (left) throw badRequest(`Encore ${left} match${left > 1 ? 's' : ''} du Top 14 à jouer dans cette journée : les duels se calculent tout seuls après le dernier.`);
  return closeGameweekForLeague(db, leagueId, gameweek);
}

/** Détail d'un match. Les compos et cartes adverses ne sont révélées qu'au coup d'envoi. */
export function fixtureDetail(db: Db, userId: number, leagueId: number, fixtureId: number) {
  requireMembership(db, userId, leagueId);
  const f = get<{
    id: number; round: number; gameweek: number; status: string; home_member_id: number | null; away_member_id: number | null;
    home_score: number | null; away_score: number | null; home_points: number | null; away_points: number | null; details: string | null;
    home_team: string; away_team: string; first_kickoff: string;
  }>(
    db,
    `SELECT f.*, COALESCE(h.team_name,'Équipe supprimée') AS home_team, COALESCE(a.team_name,'Équipe supprimée') AS away_team, g.first_kickoff
       FROM league_fixtures f JOIN gameweeks g ON g.number = f.gameweek
       LEFT JOIN league_members h ON h.id = f.home_member_id LEFT JOIN league_members a ON a.id = f.away_member_id
      WHERE f.id = ? AND f.league_id = ?`,
    [fixtureId, leagueId],
  );
  if (!f) throw notFound('Match introuvable');
  const revealed = new Date(f.first_kickoff).getTime() <= Date.now();
  let preview: unknown = null;
  if (revealed && f.status !== 'played') {
    const players = loadPlayers(db);
    const describe = (memberId: number | null) => {
      if (!memberId) return null;
      const l = effectiveLineup(db, memberId, f.gameweek);
      return {
        card: l.card,
        slots: Object.fromEntries(Object.entries(l.slots).map(([s, id]) => [s, id ? (players.get(id)?.name ?? null) : null])),
      };
    };
    preview = { home: describe(f.home_member_id), away: describe(f.away_member_id) };
  }
  return {
    id: f.id, round: f.round, gameweek: f.gameweek, status: f.status, first_kickoff: f.first_kickoff, revealed,
    home: { member_id: f.home_member_id, team: f.home_team, score: f.home_score, points: f.home_points },
    away: { member_id: f.away_member_id, team: f.away_team, score: f.away_score, points: f.away_points },
    result: f.details ? withPhotos(db, JSON.parse(f.details) as MatchResult) : null,
    preview,
  };
}

/** Ajoute la photo actuelle de chaque joueur à une feuille de match enregistrée. */
function withPhotos(db: Db, result: MatchResult) {
  const photos = photoMap(db);
  for (const side of [result.home, result.away]) {
    for (const p of side?.players ?? []) (p as { photo?: string | null }).photo = p.playerId ? (photos.get(p.playerId) ?? null) : null;
  }
  return result;
}

/** Admin / bêta : génère des statistiques aléatoires réalistes pour tester sans données réelles. */
export function simulateStats(db: Db, gameweek: number) {
  if (!getGameweek(db, gameweek)) throw notFound('Journée introuvable');
  if (get(db, 'SELECT 1 FROM real_matches WHERE gameweek = ? LIMIT 1', [gameweek])) throw badRequest('Cette journée a de vrais matchs : les notes arrivent toutes seules après chaque match. Pour un essai, crée une journée au-delà de la 26e.');
  const players = all<{ id: number; position: Position; price: number }>(db, 'SELECT id, position, price FROM real_players WHERE active = 1');
  const rand = Math.random;
  const gauss = () => (rand() + rand() + rand() + rand() - 2) / 2; // ~N(0, 0.4)
  let n = 0;
  tx(db, () => {
    run(db, 'DELETE FROM real_match_stats WHERE gameweek = ?', [gameweek]);
    for (const p of players) {
      if (rand() < 0.35) continue; // non convoqué
      const starter = rand() < 0.7;
      const minutes = starter ? 50 + Math.floor(rand() * 31) : 10 + Math.floor(rand() * 30);
      const quality = Math.min(1, p.price / 40);
      const rating = Math.max(1, Math.min(10, Math.round((5.3 + quality * 1.6 + gauss() * 2.6) * 2) / 2));
      const back = !['PIL', 'TAL', '2L', '3L'].includes(p.position);
      const tryChance = (back ? 0.16 : 0.07) * (rating / 6);
      const tries = rand() < tryChance ? (rand() < 0.15 ? 2 : 1) : 0;
      const kicker = p.position === 'DO' && starter;
      const conversions = kicker ? Math.floor(rand() * 4) : 0;
      const penalties = kicker ? Math.floor(rand() * 5) : 0;
      const dropGoals = kicker && rand() < 0.08 ? 1 : 0;
      run(
        db,
        'INSERT INTO real_match_stats (player_id, gameweek, minutes, rating, tries, conversions, penalties, drop_goals) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [p.id, gameweek, minutes, rating, tries, conversions, penalties, dropGoals],
      );
      n++;
    }
  });
  return { gameweek, players: n };
}
