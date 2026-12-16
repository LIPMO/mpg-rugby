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
