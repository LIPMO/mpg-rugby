// Draft express : complète d'un coup les effectifs d'une ligue avec des équipes équilibrées.
import { all, type Db, get, run } from '../db.ts';
import type { Position } from '../rules/constants.ts';
import { RULES } from '../rules/constants.ts';
import { logTransfer } from './transfers.ts';

/** Effectif type : 15 titulaires et 8 remplaçants (5 avants, 3 trois-quarts). */
export const SQUAD: Record<Position, { starters: number; bench: number }> = {
  PIL: { starters: 2, bench: 2 },
  TAL: { starters: 1, bench: 1 },
  '2L': { starters: 2, bench: 1 },
  '3L': { starters: 3, bench: 1 },
  DM: { starters: 1, bench: 1 },
  DO: { starters: 1, bench: 1 },
  CEN: { starters: 2, bench: 1 },
  AIL: { starters: 2, bench: 0 },
  ARR: { starters: 1, bench: 0 },
};
export const SQUAD_SIZE = 23;
/** Part du budget que la draft peut dépenser : le reste sert au mercato. */
const SPEND = 0.8;

export interface PoolPlayer {
  id: number;
  position: Position;
  price: number;
}

/** Postes qui manquent pour atteindre l'effectif type : titulaires d'abord. */
export function missingPositions(have: Position[]): { position: Position; starter: boolean }[] {
  const count = new Map<Position, number>();
  for (const p of have) count.set(p, (count.get(p) ?? 0) + 1);
  const starters: { position: Position; starter: boolean }[] = [];
  const bench: { position: Position; starter: boolean }[] = [];
  for (const [position, need] of Object.entries(SQUAD) as [Position, { starters: number; bench: number }][]) {
    const n = count.get(position) ?? 0;
    for (let i = n; i < need.starters; i++) starters.push({ position, starter: true });
    for (let i = Math.max(n, need.starters); i < need.starters + need.bench; i++) bench.push({ position, starter: false });
  }
  return [...shuffle(starters), ...shuffle(bench)].slice(0, Math.max(0, RULES.MAX_ROSTER - have.length));
}

export function shuffle<T>(list: T[], random = Math.random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Choisit un joueur du poste dont le prix colle à ce que l'équipe peut mettre. */
export function pickPlayer(pool: PoolPlayer[], position: Position, ideal: number, max: number): PoolPlayer | undefined {
  const free = pool.filter((p) => p.position === position).sort((a, b) => b.price - a.price);
  if (!free.length) return undefined;
  const near = free.filter((p) => p.price <= Math.min(max, ideal));
  if (near.length) return near[Math.floor(Math.random() * Math.min(3, near.length))];
  return free.filter((p) => p.price <= max).at(-1) ?? free.at(-1);
}

interface Team {
  id: number;
  budget: number;
  cap: number;
  needs: { position: Position; starter: boolean }[];
  picks: PoolPlayer[];
  spent: number;
}

/** Répartit les joueurs entre des équipes (sans toucher à la base). L'équipe la moins dépensière choisit en premier. */
export function draftTeams(pool: PoolPlayer[], teams: { id: number; budget: number; have: Position[] }[]): Map<number, PoolPlayer[]> {
  let free = pool;
  const list: Team[] = teams.map((t) => ({
    id: t.id,
    budget: t.budget,
    cap: Math.max(1, Math.floor(t.budget * (t.have.length ? 0.95 : SPEND))),
    needs: missingPositions(t.have),
    picks: [],
    spent: 0,
  }));
  while (list.some((t) => t.needs.length)) {
    const order = shuffle(list.filter((t) => t.needs.length)).sort((a, b) => a.spent / a.cap - b.spent / b.cap);
    for (const t of order) {
      const need = t.needs.shift()!;
      const left = t.needs.length;
      const max = Math.max(1, t.cap - t.spent - left * 2);
      const share = (t.cap - t.spent) / (left + 1);
      const p = pickPlayer(free, need.position, share * (need.starter ? 1.2 + Math.random() * 0.7 : 0.8 + Math.random() * 0.5), max);
      if (!p) continue;
      free = free.filter((x) => x.id !== p.id);
      t.picks.push(p);
      t.spent += Math.min(p.price, t.budget - t.spent);
    }
  }
  return new Map(list.map((t) => [t.id, t.picks]));
}

/** Complète les effectifs de toute la ligue. À appeler dans une transaction. */
export function expressDraft(db: Db, leagueId: number, onlyMembers?: number[]): { members: number; players: number; stars: { team: string; player: string; price: number }[] } {
  const members = all<{ id: number; team_name: string; budget_remaining: number }>(db, 'SELECT id, team_name, budget_remaining FROM league_members WHERE league_id = ? ORDER BY id', [leagueId]).filter(
    (m) => !onlyMembers || onlyMembers.includes(m.id),
  );
  const pool = all<PoolPlayer>(
    db,
    `SELECT id, position, price FROM real_players WHERE active = 1 AND unavailable = 0
      AND id NOT IN (SELECT player_id FROM league_rosters WHERE league_id = ?)`,
    [leagueId],
  );
  const have = (id: number) => all<{ position: Position }>(db, 'SELECT p.position FROM league_rosters r JOIN real_players p ON p.id = r.player_id WHERE r.member_id = ?', [id]).map((r) => r.position);
  const teams = members.map((m) => ({ id: m.id, budget: m.budget_remaining, have: have(m.id) })).filter((t) => missingPositions(t.have).length);
  const drafted = draftTeams(pool, teams);
  const stars: { team: string; player: string; price: number }[] = [];
  let players = 0;
  for (const m of members) {
    let budget = m.budget_remaining;
    const picks = drafted.get(m.id) ?? [];
    for (const p of picks) {
      const price = Math.min(p.price, budget);
      run(db, 'INSERT INTO league_rosters (league_id, member_id, player_id, price) VALUES (?, ?, ?, ?)', [leagueId, m.id, p.id, price]);
      logTransfer(db, { leagueId, kind: 'auction', playerId: p.id, toMemberId: m.id, amount: price });
      budget -= price;
      players++;
    }
    run(db, 'UPDATE league_members SET budget_remaining = ? WHERE id = ?', [budget, m.id]);
    const best = [...picks].sort((a, b) => b.price - a.price)[0];
    if (best) {
      const p = get<{ first_name: string; last_name: string }>(db, 'SELECT first_name, last_name FROM real_players WHERE id = ?', [best.id])!;
      stars.push({ team: m.team_name, player: `${p.first_name} ${p.last_name}`, price: best.price });
    }
  }
  return { members: teams.length, players, stars };
}
