// Calendrier aller-retour (méthode du « cercle »). Avec 8 équipes : 7 journées aller + 7 retour.

export interface Pairing {
  round: number; // 1..2(n-1)
  home: number;
  away: number;
}

export function roundRobin(teamIds: number[]): Pairing[] {
  if (teamIds.length < 2 || teamIds.length % 2 !== 0) {
    throw new Error("Il faut un nombre pair d'équipes (2, 4, 6 ou 8).");
  }
  const n = teamIds.length;
  const rotating = teamIds.slice(1);
  const fixed = teamIds[0];
  const firstLeg: Pairing[] = [];
  for (let r = 0; r < n - 1; r++) {
    const order = [fixed, ...rotating];
    for (let i = 0; i < n / 2; i++) {
      const a = order[i];
      const b = order[n - 1 - i];
      // Alterne domicile/extérieur pour équilibrer.
      const swap = (r + i) % 2 === 1;
      firstLeg.push({ round: r + 1, home: swap ? b : a, away: swap ? a : b });
    }
    rotating.unshift(rotating.pop()!);
  }
  const secondLeg = firstLeg.map((p) => ({ round: p.round + (n - 1), home: p.away, away: p.home }));
  return [...firstLeg, ...secondLeg];
}

/** Nombre de journées visé par une saison : celui d'un aller-retour à 8. */
export const TARGET_ROUNDS = 14;

/**
 * Calendrier adapté au nombre de journées qui restent : autant de tours complets que possible (14 journées au plus,
 * au moins un aller-retour si ça tient), sinon un seul tour, sinon un tour écourté (`legs` = 0).
 * Saison courte : un seul tour (un aller-retour à deux managers).
 */
export function calendar(teamIds: number[], available: number, short = false): { pairings: Pairing[]; rounds: number; legs: number } {
  const leg = teamIds.length - 1;
  const double = roundRobin(teamIds);
  if (available < leg) return { pairings: double.filter((p) => p.round <= available), rounds: available, legs: 0 };
  const wanted = short ? Math.max(2, leg) : Math.max(TARGET_ROUNDS, leg * 2);
  const legs = Math.max(1, Math.floor(Math.min(available, wanted) / leg));
  const pairings: Pairing[] = [];
  for (let l = 0; l < legs; l++) {
    const back = l % 2 === 1;
    for (const p of double) if (p.round > leg === back) pairings.push({ ...p, round: p.round - (back ? leg : 0) + l * leg });
  }
  return { pairings, rounds: legs * leg, legs };
}
