/** Espaces insécables pour les textes écrits par le serveur (ceux de l'appli sont traités par babel.config.js). */
export const typo = (text: string) => text.replace(/ (?=[!?;:»](?:\s|$|[)”"’.,…]))/g, '\u00a0').replace(/« /g, '«\u00a0');

/** « 1 joueur », « 3 joueurs » (zéro reste au singulier). */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${Math.abs(n) > 1 ? many : one}`;
