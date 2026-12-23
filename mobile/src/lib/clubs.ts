// Les 14 clubs du Top 14 : code court et deux couleurs (pas de logo officiel).
export const CLUBS: Record<string, { short: string; colors: [string, string] }> = {
  Bayonne: { short: 'BAY', colors: ['#6fb7e9', '#ffffff'] },
  'Bordeaux-Bègles': { short: 'UBB', colors: ['#0b1f4b', '#8c1d2f'] },
  Castres: { short: 'CAS', colors: ['#1d4e9e', '#ffffff'] },
  Clermont: { short: 'CLE', colors: ['#ffd500', '#0a3a8c'] },
  'La Rochelle': { short: 'LAR', colors: ['#ffe000', '#111111'] },
  Lyon: { short: 'LYO', colors: ['#d3122e', '#111111'] },
  Montpellier: { short: 'MTP', colors: ['#0a2f6b', '#6cc5f0'] },
  Pau: { short: 'PAU', colors: ['#1a4344', '#94bd15'] },
  Perpignan: { short: 'PER', colors: ['#c8102e', '#ffcd00'] },
  'Racing 92': { short: 'R92', colors: ['#9fd0f0', '#ffffff'] },
  'Stade Français': { short: 'SFP', colors: ['#e5398d', '#0b2f7d'] },
  Toulon: { short: 'TLN', colors: ['#c4001a', '#111111'] },
  Toulouse: { short: 'TLS', colors: ['#d8001d', '#111111'] },
  Vannes: { short: 'VAN', colors: ['#0028b4', '#ffffff'] },
};

const PALETTE = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777', '#4f46e5', '#059669', '#b91c1c', '#7c3aed', '#0d9488', '#c2410c'];

export function clubColors(club: string): [string, string] {
  if (CLUBS[club]) return CLUBS[club].colors;
  let h = 0;
  for (const ch of club) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return [PALETTE[h % PALETTE.length], '#ffffff'];
}

export const clubShort = (club: string) => CLUBS[club]?.short ?? club.slice(0, 3).toUpperCase();
