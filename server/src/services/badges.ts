// Succès (badges) des managers : règles simples, recalculées à partir des données existantes
// (matchs joués, enchères, messages). Attribués à la clôture des journées (et au fil du Comptoir pour « Bavard »).
// Idempotent : un succès n'est attribué qu'une fois par manager (table member_badges).
import { all, type Db, get, run } from '../db.ts';
import { postSystem } from './feed.ts';
import { standings } from './leagues.ts';
import { notifyUser } from './notifications.ts';

export interface BadgeDef {
  code: string;
  emoji: string;
  label: string;
  description: string;
}

export const BADGES: BadgeDef[] = [
  { code: 'premiere_victoire', emoji: '🥇', label: 'Première victoire', description: 'Gagner un premier match.' },
  { code: 'serie_3', emoji: '🔥', label: 'Sur une bonne lancée', description: 'Gagner 3 matchs d’affilée.' },
  { code: 'serie_5', emoji: '🚂', label: 'Rouleau compresseur', description: 'Gagner 5 matchs d’affilée.' },
  { code: 'carton_plein', emoji: '💥', label: 'Carton plein', description: 'Marquer 40 points ou plus dans un match.' },
  { code: 'festival', emoji: '🎉', label: 'Festival offensif', description: 'Marquer 5 essais ou plus dans un match.' },
  { code: 'roi_bonus_offensif', emoji: '👑', label: 'Roi du bonus offensif', description: 'Décrocher 3 bonus offensifs.' },
  { code: 'muraille', emoji: '🧱', label: 'Muraille', description: 'Décrocher 2 bonus défensifs.' },
  { code: 'cadenas', emoji: '🔒', label: 'Cadenas', description: 'Gagner en encaissant moins de 10 points.' },
  { code: 'fessee', emoji: '🪓', label: 'Grosse fessée', description: 'Gagner avec 20 points d’écart ou plus.' },
  { code: 'remontada', emoji: '🔄', label: 'Remontada', description: 'Gagner juste après deux défaites de suite.' },
  { code: 'chistera_maitre', emoji: '🪄', label: 'Chistera maître', description: 'Gagner un match en jouant la carte Chistera.' },
  { code: 'leader', emoji: '📈', label: 'Leader', description: 'Être en tête du classement à l’issue d’une journée.' },
  { code: 'champion', emoji: '🏆', label: 'Champion', description: 'Remporter la saison.' },
  { code: 'mercato_royal', emoji: '💰', label: 'Mercato royal', description: 'Remporter 5 enchères au mercato.' },
  { code: 'bavard', emoji: '🗣️', label: 'Bavard', description: 'Poster 50 messages au Comptoir.' },
];
const BY_CODE = new Map(BADGES.map((b) => [b.code, b]));

export interface MatchLine {
  fixtureId: number;
  gameweek: number;
  opponentId: number | null;
  opponent: string;
  scoreFor: number;
  scoreAgainst: number;
  triesFor: number;
  tablePoints: number;
  result: 'V' | 'N' | 'D';
  bonuses: string[];
  /** joueurs de l'équipe (id, nom, points) tels que calculés pour le match */
  players: { playerId: number | null; name: string; points: number; played: boolean }[];
}

interface FixtureRow {
  id: number;
  gameweek: number;
  home_member_id: number | null;
  away_member_id: number | null;
  home_score: number;
  away_score: number;
  home_tries: number;
  away_tries: number;
  home_points: number;
  away_points: number;
  details: string | null;
  home_team: string | null;
  away_team: string | null;
}

function playedFixtures(db: Db, leagueId: number): FixtureRow[] {
  return all<FixtureRow>(
    db,
    `SELECT f.id, f.gameweek, f.home_member_id, f.away_member_id, f.home_score, f.away_score, f.home_tries, f.away_tries,
            f.home_points, f.away_points, f.details, h.team_name AS home_team, a.team_name AS away_team
       FROM league_fixtures f
       LEFT JOIN league_members h ON h.id = f.home_member_id
       LEFT JOIN league_members a ON a.id = f.away_member_id
      WHERE f.league_id = ? AND f.status = 'played' ORDER BY f.gameweek, f.id`,
    [leagueId],
  );
}

function lineFor(f: FixtureRow, memberId: number): MatchLine | null {
  const home = f.home_member_id === memberId;
  if (!home && f.away_member_id !== memberId) return null;
  let details: { bonuses?: { home?: string[]; away?: string[] }; home?: { players?: unknown[] }; away?: { players?: unknown[] } } = {};
  try {
    details = f.details ? JSON.parse(f.details) : {};
  } catch {
    details = {};
  }
  const side = home ? details.home : details.away;
  const players = ((side?.players ?? []) as { playerId: number | null; name: string; points: number; played: boolean; slot: number }[])
    .filter((p) => p.slot <= 15)
    .map((p) => ({ playerId: p.playerId, name: p.name, points: p.points ?? 0, played: !!p.played }));
  const scoreFor = home ? f.home_score : f.away_score;
  const scoreAgainst = home ? f.away_score : f.home_score;
  return {
    fixtureId: f.id,
    gameweek: f.gameweek,
    opponentId: home ? f.away_member_id : f.home_member_id,
    opponent: (home ? f.away_team : f.home_team) ?? 'Équipe supprimée',
    scoreFor,
    scoreAgainst,
    triesFor: home ? f.home_tries : f.away_tries,
    tablePoints: home ? f.home_points : f.away_points,
    result: scoreFor > scoreAgainst ? 'V' : scoreFor === scoreAgainst ? 'N' : 'D',
    bonuses: (home ? details.bonuses?.home : details.bonuses?.away) ?? [],
    players,
  };
}

/** Historique des matchs joués d'un manager, du plus ancien au plus récent. */
export function memberHistory(db: Db, leagueId: number, memberId: number): MatchLine[] {
  return playedFixtures(db, leagueId)
    .map((f) => lineFor(f, memberId))
    .filter((l): l is MatchLine => !!l);
}

/** Codes des succès mérités (et journée d'obtention) d'après l'historique. */
function earnedFromHistory(history: MatchLine[], chisteraGameweeks: Set<number>): Map<string, number | null> {
  const earned = new Map<string, number | null>();
  const award = (code: string, gw: number | null) => {
    if (!earned.has(code)) earned.set(code, gw);
  };
  let winStreak = 0;
  let lossStreak = 0;
  let offensive = 0;
  let defensive = 0;
  for (const m of history) {
    const won = m.result === 'V';
    if (won) {
      award('premiere_victoire', m.gameweek);
      if (lossStreak >= 2) award('remontada', m.gameweek);
      if (m.scoreAgainst < 10) award('cadenas', m.gameweek);
      if (m.scoreFor - m.scoreAgainst >= 20) award('fessee', m.gameweek);
      if (chisteraGameweeks.has(m.gameweek)) award('chistera_maitre', m.gameweek);
    }
    winStreak = won ? winStreak + 1 : 0;
    lossStreak = m.result === 'D' ? lossStreak + 1 : 0;
    if (winStreak >= 3) award('serie_3', m.gameweek);
    if (winStreak >= 5) award('serie_5', m.gameweek);
    if (m.scoreFor >= 40) award('carton_plein', m.gameweek);
    if (m.triesFor >= 5) award('festival', m.gameweek);
    if (m.bonuses.includes('Bonus offensif') && ++offensive >= 3) award('roi_bonus_offensif', m.gameweek);
    if (m.bonuses.includes('Bonus défensif') && ++defensive >= 2) award('muraille', m.gameweek);
  }
  return earned;
}

/** Leaders successifs : pour chaque journée jouée, le manager en tête du classement cumulé. */
function leadersByGameweek(fixtures: FixtureRow[]): Map<number, number> {
  const table = new Map<number, { pts: number; diff: number; pf: number }>();
  const leaders = new Map<number, number>();
  const gws = [...new Set(fixtures.map((f) => f.gameweek))].sort((a, b) => a - b);
  for (const gw of gws) {
    for (const f of fixtures.filter((x) => x.gameweek === gw)) {
      for (const [id, pf, pa, pts] of [
        [f.home_member_id, f.home_score, f.away_score, f.home_points],
        [f.away_member_id, f.away_score, f.home_score, f.away_points],
      ] as const) {
        if (!id) continue;
        const row = table.get(id) ?? { pts: 0, diff: 0, pf: 0 };
        row.pts += pts;
        row.diff += pf - pa;
        row.pf += pf;
        table.set(id, row);
      }
    }
    const best = [...table.entries()].sort((a, b) => b[1].pts - a[1].pts || b[1].diff - a[1].diff || b[1].pf - a[1].pf)[0];
    if (best) leaders.set(best[0], leaders.get(best[0]) ?? gw);
  }
  return leaders;
}

/**
 * Calcule et attribue les nouveaux succès de tous les managers d'une ligue.
 * Chaque nouveau succès est annoncé au Comptoir. Renvoie les succès attribués.
 */
export function awardBadges(db: Db, leagueId: number, onlyMemberId?: number) {
  const members = all<{ id: number; user_id: number | null; team_name: string }>(
    db,
    'SELECT id, user_id, team_name FROM league_members WHERE league_id = ?' + (onlyMemberId ? ' AND id = ?' : ''),
    onlyMemberId ? [leagueId, onlyMemberId] : [leagueId],
  );
  const fixtures = playedFixtures(db, leagueId);
  const leaders = leadersByGameweek(fixtures);
  const status = get<{ status: string }>(db, 'SELECT status FROM leagues WHERE id = ?', [leagueId])?.status;
  const champion = status === 'finished' && fixtures.length ? standings(db, leagueId)[0]?.member_id : undefined;
  const awarded: { memberId: number; badge: string }[] = [];

  for (const m of members) {
    const history = fixtures.map((f) => lineFor(f, m.id)).filter((l): l is MatchLine => !!l);
    const chistera = new Set(
      all<{ gameweek: number }>(
        db,
        "SELECT gameweek FROM weekly_lineups WHERE member_id = ? AND card = 'chistera' AND card_status = 'played'",
        [m.id],
      ).map((r) => r.gameweek),
    );
    const earned = earnedFromHistory(history, chistera);
    if (leaders.has(m.id)) earned.set('leader', leaders.get(m.id)!);
    if (champion === m.id) earned.set('champion', history.at(-1)?.gameweek ?? null);
    const wonBids = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM mercato_bids WHERE member_id = ? AND status = 'won'", [m.id])!.n;
    if (wonBids >= 5) earned.set('mercato_royal', null);
    const messages = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM league_messages WHERE member_id = ? AND kind = 'chat'", [m.id])!.n;
    if (messages >= 50) earned.set('bavard', null);

    for (const [code, gw] of earned) {
      const { changes } = run(db, 'INSERT OR IGNORE INTO member_badges (member_id, league_id, badge, gameweek) VALUES (?, ?, ?, ?)', [
        m.id, leagueId, code, gw,
      ]);
      if (!changes) continue;
      const b = BY_CODE.get(code)!;
      awarded.push({ memberId: m.id, badge: code });
      postSystem(db, leagueId, `🏅 ${m.team_name} débloque le succès ${b.emoji} « ${b.label} » — ${b.description}`, `badge:${m.id}:${code}`);
      if (m.user_id) {
        notifyUser(db, m.user_id, {
          leagueId,
          kind: 'badge',
          title: `${b.emoji} Succès débloqué : ${b.label}`,
          body: b.description,
          link: `/manager/${leagueId}/${m.id}`,
        });
      }
    }
  }
  return awarded;
}

/** Tous les succès (débloqués ou non) d'un manager, avec la date d'obtention. */
export function memberBadges(db: Db, memberId: number) {
  const rows = all<{ badge: string; earned_at: string; gameweek: number | null }>(
    db,
    'SELECT badge, earned_at, gameweek FROM member_badges WHERE member_id = ?',
    [memberId],
  );
  const got = new Map(rows.map((r) => [r.badge, r]));
  return BADGES.map((b) => ({ ...b, earned_at: got.get(b.code)?.earned_at ?? null, gameweek: got.get(b.code)?.gameweek ?? null }));
}
