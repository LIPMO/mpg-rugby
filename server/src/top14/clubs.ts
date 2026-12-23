// Les 14 clubs de la saison en cours : nom affiché, page Wikipédia, autres écritures rencontrées dans les sources.

export const SEASON = '2026-2027';

export interface Club {
  /** Nom affiché dans le jeu (colonne real_players.club). */
  name: string;
  full: string;
  /** Page Wikipédia (fr) qui contient l'effectif. */
  page: string;
  aliases: string[];
  colors: [string, string];
}

export const TOP14_CLUBS: Club[] = [
  { name: 'Bayonne', full: 'Aviron bayonnais', page: 'Aviron bayonnais rugby pro', aliases: ['Aviron Bayonnais', 'Bayonnais'], colors: ['#6fb7e9', '#ffffff'] },
  { name: 'Bordeaux-Bègles', full: 'Union Bordeaux-Bègles', page: 'Union Bordeaux Bègles', aliases: ['Bordeaux Bègles', 'Union Bordeaux Bègles', 'UBB', 'Bordeaux'], colors: ['#0b1f4b', '#8c1d2f'] },
  { name: 'Castres', full: 'Castres olympique', page: 'Castres olympique', aliases: ['Castres Olympique', 'CO'], colors: ['#1d4e9e', '#ffffff'] },
  { name: 'Clermont', full: 'ASM Clermont Auvergne', page: 'ASM Clermont Auvergne', aliases: ['ASM Clermont Auvergne', 'ASM Clermont', 'ASM'], colors: ['#ffd500', '#0a3a8c'] },
  { name: 'La Rochelle', full: 'Stade rochelais', page: 'Stade rochelais', aliases: ['Stade Rochelais', 'Atlantique Stade Rochelais'], colors: ['#ffe000', '#111111'] },
  { name: 'Lyon', full: 'Lyon olympique universitaire', page: 'Lyon olympique universitaire rugby', aliases: ['Lyon OU', 'LOU', 'LOU Rugby'], colors: ['#d3122e', '#111111'] },
  { name: 'Montpellier', full: 'Montpellier Hérault Rugby', page: 'Montpellier Hérault Rugby', aliases: ['Montpellier Hérault Rugby', 'Montpellier HR', 'MHR'], colors: ['#0a2f6b', '#6cc5f0'] },
  { name: 'Pau', full: 'Section paloise', page: 'Section paloise (rugby à XV)', aliases: ['Section Paloise', 'Section paloise'], colors: ['#1a4344', '#94bd15'] },
  { name: 'Perpignan', full: 'USA Perpignan', page: 'Union sportive Arlequins perpignanais', aliases: ['USA Perpignan', 'USAP'], colors: ['#c8102e', '#ffcd00'] },
  { name: 'Racing 92', full: 'Racing 92', page: 'Racing 92', aliases: ['Racing Métro 92', 'Racing'], colors: ['#9fd0f0', '#ffffff'] },
  { name: 'Stade Français', full: 'Stade français Paris', page: 'Stade français Paris rugby', aliases: ['Paris', 'Stade Français Paris', 'Stade français Paris', 'SFP'], colors: ['#e5398d', '#0b2f7d'] },
  { name: 'Toulon', full: 'RC Toulon', page: 'Rugby club toulonnais', aliases: ['RC Toulonnais', 'RC Toulon', 'RCT'], colors: ['#c4001a', '#111111'] },
  { name: 'Toulouse', full: 'Stade toulousain', page: 'Stade toulousain', aliases: ['Stade Toulousain'], colors: ['#d8001d', '#111111'] },
  { name: 'Vannes', full: 'RC Vannes', page: 'Rugby club vannetais', aliases: ['RC Vannes', 'Rugby Club Vannetais'], colors: ['#0028b4', '#ffffff'] },
];

/** Minuscules sans accents ni ponctuation : « Bordeaux-Bègles » = « Bordeaux Bègles ». */
export function foldName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const BY_ALIAS = new Map<string, Club>();
for (const c of TOP14_CLUBS) for (const a of [c.name, c.full, c.page, ...c.aliases]) BY_ALIAS.set(foldName(a), c);

export function findClub(name: string | null | undefined): Club | undefined {
  return name ? BY_ALIAS.get(foldName(name)) : undefined;
}
