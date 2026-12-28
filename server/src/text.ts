/** « 1 joueur », « 3 joueurs » (zéro reste au singulier). */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${Math.abs(n) > 1 ? many : one}`;
