// Cote des joueurs : une estimation de leur niveau (0 à 1) d'où viennent la mise à prix et le moteur de notes.
import type { SquadEntry } from './wikitext.ts';

export const MIN_PRICE = 1;
export const MAX_PRICE = 50;

const TIER: Record<string, number> = {
  FRA: 1, NZL: 1, RSA: 1, ENG: 0.97, IRL: 0.97, ARG: 0.93, AUS: 0.93, SCO: 0.93, WAL: 0.85, FIJ: 0.85, ITA: 0.8,
  GEO: 0.62, SAM: 0.62, TGA: 0.6, JPN: 0.6, USA: 0.42, URU: 0.42, POR: 0.42, ESP: 0.4, ROU: 0.38, CHI: 0.4, NAM: 0.38, CAN: 0.38,
};

export interface Production {
  tries: number;
  points: number;
}

export function ageOn(birth: string | null, at: Date): number | null {
  if (!birth) return null;
  const b = new Date(`${birth}T00:00:00Z`);
  let age = at.getUTCFullYear() - b.getUTCFullYear();
  const m = at.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && at.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

export function skillOf(p: Pick<SquadEntry, 'birth' | 'nation' | 'caps' | 'under20' | 'arrived' | 'position'>, prod: Production, at: Date): number {
  const tier = TIER[p.nation ?? ''] ?? 0.35;
  // Sélections : rendement décroissant (22 capes ≈ 63 % du maximum). International sans nombre connu : estimation prudente.
  const caps = p.caps ?? 9;
  const international = (1 - Math.exp(-caps / 22)) * tier;
  const age = ageOn(p.birth, at);
  const byAge = age === null ? 0.35 : age < 20 ? 0.12 : age < 22 ? 0.3 : age < 24 ? 0.6 : age < 32 ? 1 : age < 34 ? 0.85 : 0.6;
  // Un jeune déjà installé en sélection n'est plus un espoir.
  const maturity = age !== null && age < 24 ? Math.max(byAge, Math.min(1, (p.caps ?? 0) / 15)) : byAge;
  const seasons = p.arrived ? Math.min(6, Math.max(0, at.getUTCFullYear() - p.arrived)) : 1.5;
  const production = Math.min(1, prod.tries / 8 + prod.points / 130);
  const raw = 0.05 + 0.54 * international + 0.17 * maturity + 0.05 * (seasons / 6) + (p.under20 && caps === 0 ? 0.07 : 0) + 0.24 * production;
  // Un cadre international qui vieillit reste cher, mais un peu moins.
  const fade = age !== null && age >= 34 ? 0.88 : 1;
  return Math.max(0.03, Math.min(1, raw * fade));
}

export function priceOf(skill: number): number {
  const p = MIN_PRICE + (MAX_PRICE - MIN_PRICE) * Math.pow(Math.min(1, skill / 0.86), 2.1);
  return Math.max(MIN_PRICE, Math.min(MAX_PRICE, Math.round(p)));
}
