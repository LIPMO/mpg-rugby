// Compo automatique : la meilleure affectation possible des joueurs aux numéros 1 à 15, puis le banc.
import { BENCH_SLOTS, lineOfPosition, type Position, SLOT_POSITIONS, STARTER_SLOTS } from './constants.ts';

export interface Candidate {
  id: number;
  position: Position;
  /** Note attendue du joueur (0 à 10). */
  value: number;
}

/** Affectation à coût minimal (méthode hongroise), lignes ≤ colonnes. Renvoie la colonne de chaque ligne. */
function assign(cost: number[][]): number[] {
  const n = cost.length;
  const m = cost[0]?.length ?? 0;
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(m + 1).fill(0);
  const row = new Array<number>(m + 1).fill(0);
  const way = new Array<number>(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    row[0] = i;
    let j0 = 0;
    const min = new Array<number>(m + 1).fill(Infinity);
    const used = new Array<boolean>(m + 1).fill(false);
    do {
      used[j0] = true;
      let delta = Infinity;
      let next = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const c = cost[row[j0] - 1][j - 1] - u[row[j0]] - v[j];
        if (c < min[j]) {
          min[j] = c;
          way[j] = j0;
        }
        if (min[j] < delta) {
          delta = min[j];
          next = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[row[j]] += delta;
          v[j] -= delta;
        } else min[j] -= delta;
      }
      j0 = next;
    } while (row[j0] !== 0);
    do {
      row[j0] = row[way[j0]];
      j0 = way[j0];
    } while (j0);
  }
  const out = new Array<number>(n).fill(-1);
  for (let j = 1; j <= m; j++) if (row[j]) out[row[j] - 1] = j - 1;
  return out;
}

const EMPTY = 1_000;
const FORBIDDEN = 1_000_000;

/** Remplit les places vides ; les places déjà prises dans `kept` ne bougent pas. */
export function autoLineup(players: Candidate[], kept: Record<string, number | null> = {}): Record<string, number | null> {
  const slots: Record<string, number | null> = {};
  for (const [k, id] of Object.entries(kept)) if (id) slots[k] = id;
  const taken = new Set(Object.values(slots));
  const free = players.filter((p) => !taken.has(p.id));
  const open = STARTER_SLOTS.filter((s) => !slots[s]);
  if (open.length && free.length) {
    const cost = open.map((s) => [
      ...free.map((p) => {
        const rank = SLOT_POSITIONS[s].indexOf(p.position);
        return rank < 0 ? FORBIDDEN : 100 - p.value * 10 + rank * 8;
      }),
      ...open.map(() => EMPTY),
    ]);
    assign(cost).forEach((col, i) => {
      if (col >= 0 && col < free.length && cost[i][col] < EMPTY) {
        slots[open[i]] = free[col].id;
        taken.add(free[col].id);
      }
    });
  }
  // Banc : cinq avants et trois trois-quarts, les meilleurs d'abord.
  const rest = free.filter((p) => !taken.has(p.id)).sort((a, b) => b.value - a.value);
  const count = { AV: 5, TQ: 3 };
  const byId = new Map(players.map((p) => [p.id, p]));
  const seats = BENCH_SLOTS.filter((s) => !slots[s]);
  for (const s of BENCH_SLOTS) if (slots[s]) count[lineOfPosition(byId.get(slots[s]!)?.position ?? 'PIL')]--;
  const bench: Candidate[] = [];
  for (const p of rest) {
    const line = lineOfPosition(p.position);
    if (bench.length < seats.length && count[line] > 0) {
      count[line]--;
      bench.push(p);
    }
  }
  for (const p of rest) if (bench.length < seats.length && !bench.includes(p)) bench.push(p);
  bench.sort((a, b) => Number(lineOfPosition(a.position) === 'TQ') - Number(lineOfPosition(b.position) === 'TQ'));
  bench.forEach((p, i) => (slots[seats[i]] = p.id));
  return slots;
}
