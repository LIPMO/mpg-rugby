// Rafraîchit la photo de la saison livrée avec le jeu : node scripts/top14-instantane.ts
import { writeFileSync } from 'node:fs';
import { SEASON } from '../src/top14/clubs.ts';
import { fetchRounds, fetchSquads, mergeResults, ROUNDS } from '../src/top14/season.ts';

const { players, results, clubs } = await fetchSquads();
console.log(`${players.length} joueurs, ${clubs.length} clubs, ${results.length} résultats`);
if (clubs.length < 14) throw new Error('Effectifs incomplets : rien n’est écrit.');
const matches = mergeResults(await fetchRounds(Array.from({ length: ROUNDS }, (_, i) => i + 1)), results);
console.log(`${matches.length} matchs, ${matches.filter((m) => m.status === 'finished').length} terminés`);
if (matches.length < 150) throw new Error('Calendrier incomplet : rien n’est écrit.');
const lines = (a: unknown[]) => `[\n${a.map((x) => JSON.stringify(x)).join(',\n')}\n]`;
writeFileSync(
  new URL('../src/top14/saison.json', import.meta.url),
  `{\n"season": ${JSON.stringify(SEASON)},\n"fetchedAt": ${JSON.stringify(new Date().toISOString())},\n"source": "Effectifs et résultats : Wikipédia (CC BY-SA 4.0). Horaires et scores : TheSportsDB.",\n"players": ${lines(players)},\n"matches": ${lines(matches)}\n}\n`,
);
console.log('écrit');
