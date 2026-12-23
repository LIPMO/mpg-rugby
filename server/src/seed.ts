// Données de démonstration (TOP14_AUTO=false) : joueurs FICTIFS répartis dans les clubs, et 26 journées.
// Par défaut, ce sont les vrais effectifs et le vrai calendrier du Top 14 qui sont chargés (top14/sync.ts).
import { type Db, get, run, tx } from './db.ts';
import type { Position } from './rules/constants.ts';

export const DEMO_CLUBS = [
  'Toulouse', 'Bordeaux-Bègles', 'Toulon', 'La Rochelle', 'Clermont', 'Racing 92', 'Stade Français',
  'Castres', 'Pau', 'Bayonne', 'Montpellier', 'Lyon', 'Perpignan', 'Vannes',
];

const FIRST = ['Antoine', 'Baptiste', 'Cyril', 'Damien', 'Étienne', 'Florian', 'Grégory', 'Hugo', 'Iban', 'Julien',
  'Kévin', 'Léo', 'Mathis', 'Nicolas', 'Olivier', 'Pierre', 'Quentin', 'Romain', 'Sébastien', 'Thibault',
  'Ugo', 'Victor', 'Yann', 'Zacharie', 'Arnaud', 'Bastien', 'Clément', 'Dorian', 'Enzo', 'Fabien'];
const LAST = ['Arrieta', 'Bordenave', 'Castagnède', 'Dufourcq', 'Etcheverry', 'Fabre', 'Garat', 'Haritschelhar',
  'Irigoyen', 'Labat', 'Marty', 'Nogué', 'Ospital', 'Pujol', 'Querol', 'Rouquet', 'Salles', 'Tastet', 'Urruty',
  'Vergé', 'Bayle', 'Cazenave', 'Darrigade', 'Espil', 'Fourcade', 'Gascou', 'Hourcade', 'Lacaze', 'Mounet',
  'Peyrot', 'Roumat', 'Soulé', 'Tauzin', 'Barrère', 'Capdevielle', 'Duclos', 'Lartigue', 'Marsan', 'Pémartin', 'Sarrat'];

const SQUAD: [Position, number][] = [
  ['PIL', 5], ['TAL', 3], ['2L', 4], ['3L', 6], ['DM', 2], ['DO', 2], ['CEN', 3], ['AIL', 3], ['ARR', 2],
];

/** Vrai pour un nom sorti du générateur ci-dessus (joueurs fictifs des premières versions). */
export const isDemoName = (first: string, last: string) => FIRST.includes(first) && LAST.includes(last);

/** Générateur pseudo-aléatoire déterministe (mêmes données à chaque installation). */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedDemoPlayers(db: Db): number {
  const count = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_players')!.n;
  if (count > 0) return 0;
  const rand = mulberry32(14);
  let inserted = 0;
  tx(db, () => {
    for (const club of DEMO_CLUBS) {
      const used = new Set<string>();
      for (const [position, n] of SQUAD) {
        for (let i = 0; i < n; i++) {
          let first: string;
          let last: string;
          do {
            first = FIRST[Math.floor(rand() * FIRST.length)];
            last = LAST[Math.floor(rand() * LAST.length)];
          } while (used.has(first + last));
          used.add(first + last);
          const r = rand();
          const price = r > 0.93 ? 30 + Math.floor(rand() * 16) : r > 0.7 ? 15 + Math.floor(rand() * 15) : 3 + Math.floor(rand() * 12);
          run(db, 'INSERT INTO real_players (first_name, last_name, club, position, price) VALUES (?, ?, ?, ?, ?)', [
            first, last, club, position, price,
          ]);
          inserted++;
        }
      }
    }
  });
  return inserted;
}

/** 26 journées hebdomadaires ; la 1re le samedi suivant à 14h30 (heure de Paris en hiver ≈ 13h30 UTC). */
export function seedGameweeks(db: Db, from = new Date()): number {
  const count = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM gameweeks')!.n;
  if (count > 0) return 0;
  const first = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), 13, 30));
  const daysToSaturday = (6 - first.getUTCDay() + 7) % 7 || 7;
  first.setUTCDate(first.getUTCDate() + daysToSaturday);
  tx(db, () => {
    for (let n = 1; n <= 26; n++) {
      const d = new Date(first.getTime() + (n - 1) * 7 * 24 * 3600 * 1000);
      run(db, 'INSERT INTO gameweeks (number, label, first_kickoff) VALUES (?, ?, ?)', [n, `Journée ${n}`, d.toISOString()]);
    }
  });
  return 26;
}
