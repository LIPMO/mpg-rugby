// Mercato « avancé » : liste filtrable/triable avec forme des joueurs, liste de souhaits,
// comparateur de joueurs et budget détaillé.
import { all, type Db, get, run } from '../db.ts';
import { badRequest, notFound } from '../errors.ts';
import { type Position, POSITIONS, RULES } from '../rules/constants.ts';
import { requireMembership } from './leagues.ts';
import { playerDetail } from './stats.ts';

/** Nombre de joueurs conseillé par poste pour un effectif complet (XV + banc + rotations). */
export const RECOMMENDED_BY_POSITION: Record<Position, number> = {
  PIL: 3,
  TAL: 2,
  '2L': 3,
  '3L': 4,
  DM: 2,
  DO: 2,
  CEN: 3,
  AIL: 2,
  ARR: 2,
};

export type PlayerSort = 'price' | 'rating' | 'form' | 'name';

export interface PlayerFilters {
  position?: Position;
  club?: string;
  search?: string;
  minPrice?: number;
  maxPrice?: number;
  available?: boolean;
  favorites?: boolean;
  sort?: PlayerSort;
  order?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

export interface ScoutedPlayer {
  id: number;
  first_name: string;
  last_name: string;
  club: string;
  position: Position;
  price: number;
  photo: string | null;
  owner_member_id: number | null;
  owner_team: string | null;
  is_favorite: boolean;
  my_bid: number | null;
  matches: number;
  avg_rating: number | null;
  form: number | null;
  /** 3 dernières notes (la plus récente d'abord), uniquement les matchs joués. */
  last_ratings: { gameweek: number; rating: number }[];
}

const round2 = (x: number) => Math.round(x * 100) / 100;

/** Note moyenne de la saison + 3 dernières notes, pour une liste de joueurs (ou tous si ids absent). */
export function formOf(db: Db, ids?: number[]) {
  const filter = ids ? `AND player_id IN (${ids.map(() => '?').join(',') || 'NULL'})` : '';
  const params = ids ?? [];
  const agg = new Map(
    all<{ player_id: number; n: number; avg: number }>(
      db,
      `SELECT player_id, COUNT(*) AS n, AVG(rating) AS avg FROM real_match_stats WHERE minutes > 0 ${filter} GROUP BY player_id`,
      params,
    ).map((r) => [r.player_id, r]),
  );
  const last = new Map<number, { gameweek: number; rating: number }[]>();
  for (const r of all<{ player_id: number; gameweek: number; rating: number }>(
    db,
    `SELECT player_id, gameweek, rating FROM (
       SELECT player_id, gameweek, rating, ROW_NUMBER() OVER (PARTITION BY player_id ORDER BY gameweek DESC) AS rn
         FROM real_match_stats WHERE minutes > 0 ${filter}
     ) WHERE rn <= 3 ORDER BY player_id, gameweek DESC`,
    params,
  )) {
    const list = last.get(r.player_id) ?? [];
    list.push({ gameweek: r.gameweek, rating: r.rating });
    last.set(r.player_id, list);
  }
  return (id: number) => {
    const a = agg.get(id);
    const l = last.get(id) ?? [];
    return {
      matches: a?.n ?? 0,
      avg_rating: a ? round2(a.avg) : null,
      form: l.length ? round2(l.reduce((s, x) => s + x.rating, 0) / l.length) : null,
      last_ratings: l,
    };
  };
}

export function searchPlayers(db: Db, userId: number, leagueId: number, f: PlayerFilters) {
  const { league, member } = requireMembership(db, userId, leagueId);
  if (f.minPrice !== undefined && f.maxPrice !== undefined && f.minPrice > f.maxPrice) throw badRequest('Prix minimum supérieur au prix maximum');
  const where = ['p.active = 1'];
  const params: (string | number)[] = [leagueId, member.id, member.id, league.mercato_round];
  if (f.position) {
    where.push('p.position = ?');
    params.push(f.position);
  }
  if (f.club) {
    where.push('p.club = ?');
    params.push(f.club);
  }
  if (f.search) {
    where.push("(p.first_name || ' ' || p.last_name || ' ' || p.club) LIKE ?");
    params.push(`%${f.search.replace(/[%_]/g, '')}%`);
  }
  if (f.minPrice !== undefined) {
    where.push('p.price >= ?');
    params.push(f.minPrice);
  }
  if (f.maxPrice !== undefined) {
    where.push('p.price <= ?');
    params.push(f.maxPrice);
  }
  if (f.available) where.push('r.id IS NULL');
  if (f.favorites) where.push('w.player_id IS NOT NULL');
  const rows = all<{
    id: number;
    first_name: string;
    last_name: string;
    club: string;
    position: Position;
    price: number;
    photo: string | null;
    owner_member_id: number | null;
    owner_team: string | null;
    fav: number | null;
    my_bid: number | null;
  }>(
    db,
    `SELECT p.id, p.first_name, p.last_name, p.club, p.position, p.price, photo_path(p.photo_file, p.photo_source) AS photo,
            r.member_id AS owner_member_id, m.team_name AS owner_team, w.player_id AS fav, b.amount AS my_bid
       FROM real_players p
       LEFT JOIN league_rosters r ON r.player_id = p.id AND r.league_id = ?
       LEFT JOIN league_members m ON m.id = r.member_id
       LEFT JOIN mercato_wishlist w ON w.player_id = p.id AND w.member_id = ?
       LEFT JOIN mercato_bids b ON b.player_id = p.id AND b.member_id = ? AND b.round = ? AND b.status = 'pending'
      WHERE ${where.join(' AND ')}`,
    params,
  );
  const form = formOf(db);
  const players: ScoutedPlayer[] = rows.map(({ fav, ...p }) => ({ ...p, is_favorite: fav !== null, ...form(p.id) }));

  const sort = f.sort ?? 'price';
  const dir = (f.order ?? (sort === 'name' ? 'asc' : 'desc')) === 'asc' ? 1 : -1;
  const byName = (a: ScoutedPlayer, b: ScoutedPlayer) => a.last_name.localeCompare(b.last_name, 'fr') || a.first_name.localeCompare(b.first_name, 'fr');
  const key = (p: ScoutedPlayer): number | null => (sort === 'price' ? p.price : sort === 'rating' ? p.avg_rating : sort === 'form' ? p.form : null);
  players.sort((a, b) => {
    if (sort === 'name') return dir * byName(a, b);
    const ka = key(a);
    const kb = key(b);
    // Joueurs sans note toujours en fin de liste, quel que soit le sens du tri.
    if (ka === null && kb !== null) return 1;
    if (kb === null && ka !== null) return -1;
    if (ka !== null && kb !== null && ka !== kb) return dir * (ka - kb);
    return byName(a, b);
  });
  const offset = f.offset ?? 0;
  const limit = Math.min(f.limit ?? 50, 200);
  return { total: players.length, offset, limit, players: players.slice(offset, offset + limit) };
}

// ---------- Liste de souhaits ----------

export function listWishlist(db: Db, userId: number, leagueId: number) {
  const { league, member } = requireMembership(db, userId, leagueId);
  const rows = all<{ id: number; first_name: string; last_name: string; club: string; position: Position; price: number; photo: string | null; owner_member_id: number | null; owner_team: string | null; added_at: string; my_bid: number | null }>(
    db,
    `SELECT p.id, p.first_name, p.last_name, p.club, p.position, p.price, photo_path(p.photo_file, p.photo_source) AS photo,
            r.member_id AS owner_member_id, m.team_name AS owner_team, w.created_at AS added_at, b.amount AS my_bid
       FROM mercato_wishlist w JOIN real_players p ON p.id = w.player_id
       LEFT JOIN league_rosters r ON r.player_id = p.id AND r.league_id = ?
       LEFT JOIN league_members m ON m.id = r.member_id
       LEFT JOIN mercato_bids b ON b.player_id = p.id AND b.member_id = w.member_id AND b.round = ? AND b.status = 'pending'
      WHERE w.member_id = ? ORDER BY w.created_at DESC`,
    [leagueId, league.mercato_round, member.id],
  );
  const form = formOf(db, rows.map((r) => r.id));
  return rows.map((r) => ({ ...r, is_favorite: true, ...form(r.id) }));
}

export function setFavorite(db: Db, userId: number, leagueId: number, playerId: number, favorite: boolean) {
  const { member } = requireMembership(db, userId, leagueId);
  if (favorite) {
    if (!get(db, 'SELECT 1 FROM real_players WHERE id = ?', [playerId])) throw notFound('Joueur introuvable');
    const n = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM mercato_wishlist WHERE member_id = ?', [member.id])!.n;
    if (n >= 100) throw badRequest('Ta liste de souhaits est pleine (100 joueurs maximum)');
    run(db, 'INSERT OR IGNORE INTO mercato_wishlist (member_id, player_id) VALUES (?, ?)', [member.id, playerId]);
  } else {
    run(db, 'DELETE FROM mercato_wishlist WHERE member_id = ? AND player_id = ?', [member.id, playerId]);
  }
  return { playerId, favorite };
}

// ---------- Comparateur ----------

export function comparePlayers(db: Db, userId: number, leagueId: number, a: number, b: number) {
  if (a === b) throw badRequest('Choisis deux joueurs différents');
  const pa = playerDetail(db, userId, leagueId, a);
  const pb = playerDetail(db, userId, leagueId, b);
  const extra = (d: ReturnType<typeof playerDetail>) => {
    const played = d.history.filter((h) => h.minutes > 0);
    const n = played.length || 1;
    return {
      ...d,
      extra: {
        last_ratings: played.slice(0, 3).map((h) => ({ gameweek: h.gameweek, rating: h.rating })),
        best_rating: played.length ? Math.max(...played.map((h) => h.rating)) : null,
        avg_minutes: played.length ? Math.round(d.summary.minutes / n) : null,
        points_per_match: played.length ? round2(d.summary.points / n) : null,
        tries_per_match: played.length ? round2(d.summary.tries / n) : null,
        conversions: played.reduce((s, h) => s + h.conversions, 0),
        penalties: played.reduce((s, h) => s + h.penalties, 0),
        drop_goals: played.reduce((s, h) => s + h.drop_goals, 0),
      },
    };
  };
  return { a: extra(pa), b: extra(pb) };
}

// ---------- Budget détaillé ----------

export function budgetDetails(db: Db, userId: number, leagueId: number) {
  const { league, member } = requireMembership(db, userId, leagueId);
  const committed = get<{ total: number; n: number }>(
    db,
    "SELECT COALESCE(SUM(amount), 0) AS total, COUNT(*) AS n FROM mercato_bids WHERE member_id = ? AND round = ? AND status = 'pending'",
    [member.id, league.mercato_round],
  )!;
  const roster = all<{ position: Position; paid: number; price: number }>(
    db,
    'SELECT p.position, r.price AS paid, p.price FROM league_rosters r JOIN real_players p ON p.id = r.player_id WHERE r.member_id = ?',
    [member.id],
  );
  const pendingByPos = new Map(
    all<{ position: Position; n: number }>(
      db,
      `SELECT p.position, COUNT(*) AS n FROM mercato_bids b JOIN real_players p ON p.id = b.player_id
        WHERE b.member_id = ? AND b.round = ? AND b.status = 'pending' GROUP BY p.position`,
      [member.id, league.mercato_round],
    ).map((r) => [r.position, r.n]),
  );
  // Sommes promises dans mes offres d'échange en attente (versées seulement si l'échange est accepté).
  const tradeCash = get<{ total: number }>(
    db,
    `SELECT COALESCE(SUM(CASE WHEN from_member_id = ? AND cash > 0 THEN cash WHEN to_member_id = ? AND cash < 0 THEN -cash ELSE 0 END), 0) AS total
       FROM trade_offers WHERE league_id = ? AND status = 'pending'`,
    [member.id, member.id, leagueId],
  )!.total;
  const positions = POSITIONS.map((position) => {
    const count = roster.filter((r) => r.position === position).length;
    const recommended = RECOMMENDED_BY_POSITION[position];
    return { position, count, pendingBids: pendingByPos.get(position) ?? 0, recommended, missing: Math.max(0, recommended - count) };
  });
  return {
    budget: member.budget_remaining,
    initialBudget: league.budget,
    committed: committed.total,
    pendingBids: committed.n,
    available: member.budget_remaining - committed.total,
    tradeCashOffered: tradeCash,
    rosterValue: roster.reduce((s, r) => s + r.paid, 0),
    rosterMarketValue: roster.reduce((s, r) => s + r.price, 0),
    rosterSize: roster.length,
    maxRoster: RULES.MAX_ROSTER,
    minToPlay: RULES.MIN_ROSTER_TO_PLAY,
    positions,
  };
}
