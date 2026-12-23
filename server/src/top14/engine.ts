// Moteur Brémus : à partir du vrai score d'un match (et de ses essais), estime la feuille de match de chaque joueur.
// Fonction pure et reproductible : le même match donne toujours les mêmes notes.
import type { Position } from '../rules/constants.ts';

export interface EnginePlayer {
  id: number;
  position: Position;
  skill: number;
  nation: string | null;
  caps: number;
  seasonTries: number;
  seasonPoints: number;
}

export interface StatLine {
  playerId: number;
  started: boolean;
  minutes: number;
  rating: number;
  tries: number;
  conversions: number;
  penalties: number;
  dropGoals: number;
}

export interface SheetEntry {
  playerId: number;
  started: boolean;
  minutes?: number;
  tries?: number;
  conversions?: number;
  penalties?: number;
  dropGoals?: number;
  yellow?: number;
  red?: number;
}

export interface SideInput {
  players: EnginePlayer[];
  score: number;
  against: number;
  tries: number | null;
  /** Vraie feuille de match, si quelqu'un l'a saisie : la composition et les marqueurs ne sont plus estimés. */
  sheet?: SheetEntry[];
}

/** Nombre pseudo-aléatoire stable (0 à 1) pour une clé donnée. */
export function chance(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const bell = (key: string) => (chance(`${key}a`) + chance(`${key}b`) + chance(`${key}c`) + chance(`${key}d`) - 2) * 1.73; // ≈ loi normale réduite
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Décompose un score en essais, transformations, pénalités et drops. */
export function decompose(score: number, tries: number | null, key: string): { tries: number; conversions: number; penalties: number; drops: number } {
  let best = { tries: tries ?? 0, conversions: 0, penalties: 0, cost: Infinity };
  const options = tries === null ? Array.from({ length: Math.floor(score / 5) + 1 }, (_, i) => i) : [tries];
  for (const t of options) {
    for (let c = 0; c <= t; c++) {
      const rest = score - 5 * t - 2 * c;
      if (rest < 0 || rest % 3 !== 0) continue;
      const p = rest / 3;
      const cost = Math.abs(c - 0.76 * t) + Math.abs(p - 2) * 0.55;
      if (cost < best.cost) best = { tries: t, conversions: c, penalties: p, cost };
    }
  }
  const drops = best.penalties > 0 && chance(`${key}drop`) < 0.06 ? 1 : 0;
  return { tries: best.tries, conversions: best.conversions, penalties: best.penalties - drops, drops };
}

const STARTERS: [Position, number][] = [['PIL', 2], ['TAL', 1], ['2L', 2], ['3L', 3], ['DM', 1], ['DO', 1], ['CEN', 2], ['AIL', 2], ['ARR', 1]];
const BENCH: [Position, number][] = [['PIL', 2], ['TAL', 1], ['2L', 1], ['3L', 1], ['DM', 1], ['DO', 1], ['CEN', 1]];
/** Qui dépanne quand un poste est décimé. */
const COVER: Record<Position, Position[]> = {
  PIL: ['TAL'], TAL: ['PIL', '3L'], '2L': ['3L'], '3L': ['2L'], DM: ['DO'], DO: ['CEN', 'ARR', 'DM'], CEN: ['AIL', 'DO', 'ARR'], AIL: ['ARR', 'CEN'], ARR: ['AIL', 'DO', 'CEN'],
};
const TRY_WEIGHT: Record<Position, number> = { PIL: 0.4, TAL: 1.1, '2L': 0.4, '3L': 0.9, DM: 0.9, DO: 0.5, CEN: 1.1, AIL: 1.9, ARR: 1.2 };

const SIX_NATIONS = new Set(['FRA', 'ENG', 'IRL', 'SCO', 'WAL', 'ITA', 'GEO', 'ESP', 'POR', 'ROU']);

/** Fenêtre internationale : les clubs sont souvent privés de leurs internationaux. */
export function internationalWindow(kickoff: string | null): 'automne' | 'tournoi' | null {
  if (!kickoff) return null;
  const md = kickoff.slice(5, 10);
  if (md >= '11-01' && md <= '11-30') return 'automne';
  if (md >= '02-01' && md <= '03-21') return 'tournoi';
  return null;
}

function pickSquad(players: EnginePlayer[], key: string, kickoff: string | null): { starters: EnginePlayer[]; bench: EnginePlayer[] } {
  const win = internationalWindow(kickoff);
  const away = (p: EnginePlayer) => win !== null && p.caps >= 8 && p.skill >= 0.4 && (win === 'automne' || SIX_NATIONS.has(p.nation ?? '')) && chance(`${key}sel${p.id}`) < 0.55;
  const order = players.filter((p) => !away(p)).sort((a, b) => b.skill * (0.6 + 0.8 * chance(`${key}xv${b.id}`)) - a.skill * (0.6 + 0.8 * chance(`${key}xv${a.id}`)) || a.id - b.id);
  const taken = new Set<number>();
  const take = (pos: Position, n: number) => {
    const out: EnginePlayer[] = [];
    for (const wanted of [pos, ...COVER[pos]]) {
      for (const p of order) {
        if (out.length === n) return out;
        if (p.position === wanted && !taken.has(p.id)) {
          taken.add(p.id);
          out.push(p);
        }
      }
    }
    return out;
  };
  const starters = STARTERS.flatMap(([pos, n]) => take(pos, n));
  const bench = BENCH.flatMap(([pos, n]) => take(pos, n));
  return { starters, bench };
}

function weighted<T>(items: { item: T; w: number }[], r: number): T | null {
  const total = items.reduce((a, x) => a + x.w, 0);
  let t = r * total;
  for (const x of items) {
    t -= x.w;
    if (t <= 0) return x.item;
  }
  return items.at(-1)?.item ?? null;
}

/** Feuille de match d'une équipe. `key` identifie le match et l'équipe (graine). */
export function playSide(side: SideInput, key: string, kickoff: string | null): StatLine[] {
  const byId = new Map(side.players.map((p) => [p.id, p]));
  const lines = new Map<number, StatLine & { yellow: number; red: number }>();
  const add = (p: EnginePlayer, started: boolean, minutes: number) =>
    lines.set(p.id, { playerId: p.id, started, minutes, rating: 0, tries: 0, conversions: 0, penalties: 0, dropGoals: 0, yellow: 0, red: 0 });

  const starterMinutes = (p: EnginePlayer) => {
    const front = p.position === 'PIL' || p.position === 'TAL';
    const r = chance(`${key}min${p.id}`);
    return front ? 48 + Math.floor(r * 18) : r > 0.45 ? 80 : 55 + Math.floor(r * 50);
  };
  const benchMinutes = (p: EnginePlayer) => (p.position === 'PIL' || p.position === 'TAL' ? 18 : 10) + Math.floor(chance(`${key}min${p.id}`) * 16);

  if (side.sheet?.length) {
    for (const e of side.sheet) {
      const p = byId.get(e.playerId);
      if (!p) continue;
      add(p, e.started, e.minutes ?? (e.started ? starterMinutes(p) : benchMinutes(p)));
      Object.assign(lines.get(p.id)!, { tries: e.tries ?? 0, conversions: e.conversions ?? 0, penalties: e.penalties ?? 0, dropGoals: e.dropGoals ?? 0, yellow: e.yellow ?? 0, red: e.red ?? 0 });
    }
  } else {
    const { starters, bench } = pickSquad(side.players, key, kickoff);
    for (const p of starters) add(p, true, starterMinutes(p));
    for (const p of bench) add(p, false, benchMinutes(p));
    const parts = decompose(side.score, side.tries, key);
    const scorers = [...lines.values()].map((l) => {
      const p = byId.get(l.playerId)!;
      return { item: l, w: TRY_WEIGHT[p.position] * (0.5 + p.skill) * (1 + p.seasonTries * 0.18) * (l.minutes / 80) };
    });
    for (let i = 0; i < parts.tries; i++) {
      // Essai de pénalité : personne ne le marque.
      if (chance(`${key}ep${i}`) < 0.03) continue;
      const l = weighted(scorers, chance(`${key}essai${i}`));
      if (l) l.tries++;
    }
    const kicker =
      [...starters].sort((a, b) => b.seasonPoints - a.seasonPoints)[0]?.seasonPoints > 20
        ? [...starters].sort((a, b) => b.seasonPoints - a.seasonPoints)[0]
        : (starters.find((p) => p.position === 'DO') ?? starters.find((p) => p.position === 'ARR') ?? starters.at(-1));
    const relay = bench.find((p) => p.position === 'DO');
    if (kicker) {
      const k = lines.get(kicker.id)!;
      const late = relay && k.minutes < 75 && parts.conversions > 1 ? 1 : 0;
      k.conversions = parts.conversions - late;
      k.penalties = parts.penalties;
      k.dropGoals = parts.drops;
      if (late) lines.get(relay!.id)!.conversions = late;
    }
  }

  const margin = side.score - side.against;
  const result = clamp(margin / 22, -1, 1) * 0.75 + (margin > 0 ? 0.2 : margin < 0 ? -0.2 : 0);
  for (const l of lines.values()) {
    const p = byId.get(l.playerId)!;
    const share = l.started ? 1 : 0.6;
    const kicks = Math.min(1.1, l.conversions * 0.12 + l.penalties * 0.17 + l.dropGoals * 0.35);
    const note = 5.3 + result * share + (p.skill - 0.32) * 1.7 * share + bell(`${key}note${l.playerId}`) * (l.started ? 1.0 : 0.7) + Math.min(2.2, l.tries * 0.95) + kicks - l.yellow * 1 - l.red * 2.5;
    l.rating = clamp(Math.round(note * 2) / 2, 2, 10);
  }
  return [...lines.values()].map(({ yellow: _y, red: _r, ...l }) => l);
}
