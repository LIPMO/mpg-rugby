// Crée une ligue de démonstration complète sur un serveur EN MARCHE (utile pour tester ou faire une démo).
// Usage : node scripts/demo-league.ts [http://localhost:3000] [clé admin]
// ⚠️ À n'utiliser que sur un serveur de test : la 1re journée est avancée dans le passé puis simulée.
import { SLOT_POSITIONS } from '../src/rules/constants.ts';

const BASE = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');
const ADMIN = process.argv[3] ?? process.env.ADMIN_KEY ?? 'dev-admin';

async function call<T = any>(method: string, path: string, token?: string, body?: unknown, admin = false): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(admin ? { 'x-admin-key': ADMIN } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(json)}`);
  return json as T;
}

const TEAMS = [
  ['demo1', 'Les Saucissons Volants'],
  ['demo2', 'Rillettes Club'],
  ['demo3', 'Les Piliers de Comptoir'],
  ['demo4', 'Ovalie Fromagère'],
  ['demo5', 'Les Talonneurs Fous'],
  ['demo6', 'AS Troisième Mi-Temps'],
  ['demo7', 'Les Chisteras du Dimanche'],
  ['demo8', 'Racing Apéro'],
];

const tokens: string[] = [];
for (const [username] of TEAMS) {
  const email = `${username}@demo.local`;
  try {
    tokens.push((await call('POST', '/auth/register', undefined, { email, username, password: 'motdepasse', acceptTerms: true })).token);
  } catch {
    tokens.push((await call('POST', '/auth/login', undefined, { email, password: 'motdepasse' })).token);
  }
}

// Ligue 1 : saison lancée, 1re journée jouée
const league = await call('POST', '/leagues', tokens[0], { name: 'Ligue des Copains', teamName: TEAMS[0][1] });
for (let i = 1; i < 8; i++) await call('POST', '/leagues/join', tokens[i], { code: league.invite_code, teamName: TEAMS[i][1] });

const need: Record<string, number> = { PIL: 3, TAL: 2, '2L': 3, '3L': 4, DM: 2, DO: 2, CEN: 3, AIL: 2, ARR: 2 };
const free = await call<any[]>('GET', `/leagues/${league.id}/players?available=true&limit=500`, tokens[0]);
const byPos = new Map<string, any[]>();
for (const p of free) byPos.set(p.position, [...(byPos.get(p.position) ?? []), p]);
for (let i = 0; i < 8; i++) {
  for (const [pos, n] of Object.entries(need)) {
    for (let k = 0; k < n; k++) {
      const list = byPos.get(pos) ?? [];
      const p = list.splice(Math.floor(Math.random() * Math.min(list.length, 8)), 1)[0];
      if (!p) continue;
      await call('POST', `/leagues/${league.id}/bids`, tokens[i], { playerId: p.id, amount: p.price }).catch(() => {});
    }
  }
}
await call('POST', `/leagues/${league.id}/mercato/resolve`, tokens[0]);
await call('POST', `/leagues/${league.id}/start`, tokens[0]);

async function autoLineup(token: string, leagueId: number, card: string | null) {
  const lineup = await call('GET', `/leagues/${leagueId}/lineup`, token);
  const roster = [...lineup.roster].sort((a, b) => b.price - a.price);
  const slots: Record<string, number> = {};
  for (let s = 1; s <= 15; s++) {
    const idx = roster.findIndex((p) => (SLOT_POSITIONS as any)[s].includes(p.position));
    if (idx >= 0) slots[s] = roster.splice(idx, 1)[0].id;
  }
  roster.slice(0, 8).forEach((p, k) => (slots[16 + k] = p.id));
  await call('PUT', `/leagues/${leagueId}/lineup`, token, { gameweek: lineup.gameweek.number, slots, card });
  return lineup.gameweek.number as number;
}
const cards = ['chistera', 'bus', null, 'carton_orange', null, 'coaching_50', 'troisieme_mi_temps', null];
let gw = 1;
for (let i = 0; i < 8; i++) gw = await autoLineup(tokens[i], league.id, cards[i]);

// On avance le coup d'envoi dans le passé, on simule les notes et on calcule la journée
await call('PUT', `/admin/gameweeks/${gw}`, undefined, { firstKickoff: new Date(Date.now() - 3 * 3600_000).toISOString() }, true);
await call('POST', '/admin/stats/simulate', undefined, { gameweek: gw }, true);
await call('POST', '/admin/gameweeks/close', undefined, { gameweek: gw }, true);
// Compo de la journée suivante pour le 1er manager
await autoLineup(tokens[0], league.id, null);

// Ligue 2 : en plein mercato, avec quelques enchères secrètes en cours
const league2 = await call('POST', '/leagues', tokens[0], { name: 'Ligue du Jeudi', teamName: 'Les Saucissons Volants' });
await call('POST', '/leagues/join', tokens[1], { code: league2.invite_code, teamName: 'Rillettes Club' });
await call('POST', '/leagues/join', tokens[2], { code: league2.invite_code, teamName: 'Racing Apéro' });
const free2 = await call<any[]>('GET', `/leagues/${league2.id}/players?available=true&limit=60`, tokens[0]);
for (const p of free2.slice(0, 5)) await call('POST', `/leagues/${league2.id}/bids`, tokens[0], { playerId: p.id, amount: p.price + 7 });
for (const p of free2.slice(2, 6)) await call('POST', `/leagues/${league2.id}/bids`, tokens[1], { playerId: p.id, amount: p.price + 3 });

console.log(`✅ Démo prête sur ${BASE}`);
console.log(`   Connexion : demo1@demo.local / motdepasse (… jusqu'à demo8)`);
console.log(`   Ligue des Copains (saison, J${gw} jouée) : id ${league.id}, code ${league.invite_code}`);
console.log(`   Ligue du Jeudi (mercato) : id ${league2.id}, code ${league2.invite_code}`);
