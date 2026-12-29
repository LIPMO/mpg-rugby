// v0.4 Expérience de l'appli : centre de notifications, recherche, échéances, calendrier.
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { all, get, openDb, run } from '../src/db.ts';
import { notifyUser } from '../src/services/notifications.ts';
import { seedDemoPlayers, seedGameweeks } from '../src/seed.ts';

let setups = 0;
async function setup() {
  const ip = `10.9.0.${++setups}`;
  const db = openDb(':memory:');
  seedGameweeks(db);
  seedDemoPlayers(db);
  const app = buildApp({ db });
  async function call(method: string, url: string, token?: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await app.inject({ method: method as 'GET', url, headers: { 'cf-connecting-ip': ip, ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) }, payload: body as object | undefined });
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
  }
  const tokens: string[] = [];
  const ids: number[] = [];
  for (const u of ['alice', 'bruno', 'zorro']) {
    const r = (await call('POST', '/api/auth/register', undefined, { username: u, password: 'motdepasse', acceptTerms: true })).json;
    tokens.push(r.token);
    ids.push(r.user.id);
  }
  return { db, app, call, tokens, ids };
}

test('centre de notifications : liste, non-lus, marquer lu, sécurité', async () => {
  const { db, call, tokens, ids } = await setup();
  assert.equal((await call('GET', '/api/me/notifications')).status, 401, 'connexion obligatoire');

  const n1 = notifyUser(db, ids[0], { kind: 'test', title: 'Première', link: '/settings' });
  const n2 = notifyUser(db, ids[0], { kind: 'test', title: 'Deuxième', body: 'Corps' });
  const other = notifyUser(db, ids[1], { kind: 'test', title: 'Pour Bruno' });

  const list = (await call('GET', '/api/me/notifications', tokens[0])).json;
  assert.equal(list.unread, 2);
  assert.deepEqual(list.items.map((i: { title: string }) => i.title), ['Deuxième', 'Première'], 'plus récentes d’abord');
  assert.equal(list.items[1].link, '/settings');
  assert.equal((await call('GET', '/api/me/notifications/unread-count', tokens[0])).json.unread, 2);

  // Pagination
  const page = (await call('GET', `/api/me/notifications?limit=1`, tokens[0])).json;
  assert.equal(page.items.length, 1);
  assert.equal(page.hasMore, true);
  const page2 = (await call('GET', `/api/me/notifications?limit=1&before=${page.items[0].id}`, tokens[0])).json;
  assert.equal(page2.items[0].id, n1);
  assert.equal(page2.hasMore, false);

  // Marquer lu
  const r = await call('POST', `/api/me/notifications/${n1}/read`, tokens[0]);
  assert.equal(r.status, 200);
  assert.equal(r.json.unread, 1);
  assert.equal((await call('GET', '/api/me/notifications?unread=true', tokens[0])).json.items.length, 1);

  // Sécurité : impossible de lire / marquer la notification d'un autre
  assert.equal((await call('POST', `/api/me/notifications/${other}/read`, tokens[0])).status, 404);
  assert.equal(get<{ read_at: string | null }>(db, 'SELECT read_at FROM user_notifications WHERE id = ?', [other])!.read_at, null);
  assert.ok(!(await call('GET', '/api/me/notifications', tokens[0])).json.items.some((i: { id: number }) => i.id === other));
  assert.equal((await call('POST', '/api/me/notifications/abc/read', tokens[0])).status, 400);

  // Tout marquer lu (ne touche pas aux notifications des autres)
  const all1 = (await call('POST', '/api/me/notifications/read-all', tokens[0])).json;
  assert.equal(all1.marked, 1);
  assert.equal((await call('GET', '/api/me/notifications/unread-count', tokens[0])).json.unread, 0);
  assert.equal((await call('GET', '/api/me/notifications/unread-count', tokens[1])).json.unread, 1);
  void n2;
});

test('recherche globale : joueurs (sans accents) et mes ligues', async () => {
  const { db, call, tokens } = await setup();
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Ligue du Comptoir', teamName: 'Les Saucissons' })).json;
  await call('POST', '/api/leagues', tokens[1], { name: 'Ligue secrète', teamName: 'Les B' });

  assert.equal((await call('GET', '/api/search?q=a', tokens[0])).json.players.length, 0, 'au moins 2 caractères');
  const p = all<{ id: number; first_name: string; last_name: string; club: string }>(db, "SELECT id, first_name, last_name, club FROM real_players WHERE first_name = 'Étienne' LIMIT 1")[0];
  const res = (await call('GET', `/api/search?q=${encodeURIComponent(`etienne ${p.last_name.toLowerCase()}`)}`, tokens[0])).json;
  assert.ok(res.players.some((x: { id: number }) => x.id === p.id), 'accents ignorés');
  assert.equal(res.leagueId, league.id, 'ligue de référence pour la fiche joueur');

  const byClub = (await call('GET', `/api/search?q=${encodeURIComponent('toulouse')}`, tokens[0])).json;
  assert.ok(byClub.players.length > 0 && byClub.players.every((x: { club: string }) => x.club === 'Toulouse'));
  assert.ok(byClub.players.length <= 30);

  const lg = (await call('GET', `/api/search?q=ligue`, tokens[0])).json;
  assert.deepEqual(lg.leagues.map((l: { name: string }) => l.name), ['Ligue du Comptoir'], 'seulement MES ligues');
  assert.equal((await call('GET', `/api/search?q=ligue&leagueId=${league.id}`, tokens[1])).status, 403, 'ligue d’un autre refusée');
  assert.equal((await call('GET', '/api/search?q=toulouse')).status, 401);
  // Injection : les caractères spéciaux ne cassent rien
  assert.equal((await call('GET', `/api/search?q=${encodeURIComponent("%' OR 1=1 --")}`, tokens[0])).status, 200);
});

test('échéances, calendrier et notifications automatiques (mercato + journée)', async () => {
  const { db, call, tokens, ids } = await setup();
  const admin = { 'x-admin-key': 'dev-admin' };
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Test', teamName: 'Les A' })).json;
  await call('POST', '/api/leagues/join', tokens[1], { code: league.invite_code, teamName: 'Les B' });

  // Enchères : Alice et Bruno visent le même joueur, Alice gagne
  const [p1, p2] = all<{ id: number; price: number }>(db, 'SELECT id, price FROM real_players ORDER BY id LIMIT 2');
  await call('POST', `/api/leagues/${league.id}/bids`, tokens[0], { playerId: p1.id, amount: p1.price + 5 });
  await call('POST', `/api/leagues/${league.id}/bids`, tokens[1], { playerId: p1.id, amount: p1.price });
  await call('POST', `/api/leagues/${league.id}/bids`, tokens[1], { playerId: p2.id, amount: p2.price });
  assert.equal((await call('POST', `/api/leagues/${league.id}/mercato/resolve`, tokens[0])).status, 200);
  const na = (await call('GET', '/api/me/notifications', tokens[0])).json.items.filter((i: { kind: string }) => i.kind === 'mercato_result');
  const nb = (await call('GET', '/api/me/notifications', tokens[1])).json.items.filter((i: { kind: string }) => i.kind === 'mercato_result');
  assert.equal(na.length, 1);
  assert.match(na[0].title, /1 enchère gagnée/);
  assert.equal(na[0].league_name, 'Test');
  assert.match(nb[0].title, /1 enchère gagnée, 1 perdue/);
  assert.equal((await call('GET', '/api/me/notifications', tokens[2])).json.items.length, 0, 'rien pour les autres');

  // Calendrier : réservé aux membres
  assert.equal((await call('GET', `/api/leagues/${league.id}/calendar`, tokens[2])).status, 403);
  const cal0 = (await call('GET', `/api/leagues/${league.id}/calendar`, tokens[0])).json;
  assert.ok(cal0.gameweeks.length > 0);
  assert.ok(cal0.gameweeks.every((g: { match: unknown }) => g.match === null), 'pas encore de calendrier de duels');

  assert.equal((await call('POST', `/api/leagues/${league.id}/start`, tokens[0], { short: true })).status, 200);
  const cal = (await call('GET', `/api/leagues/${league.id}/calendar`, tokens[1])).json;
  const withMatch = cal.gameweeks.filter((g: { match: unknown }) => g.match);
  assert.equal(withMatch.length, 2, 'aller-retour à 2');
  assert.equal(withMatch[0].match.opponent, 'Les A');
  assert.equal(withMatch[0].status, 'upcoming');

  // Échéances : verrouillage de la compo
  const dl = (await call('GET', '/api/me/deadlines', tokens[0])).json;
  const lineup = dl.deadlines.find((d: { kind: string }) => d.kind === 'lineup');
  assert.equal(lineup.leagueId, league.id);
  assert.equal(lineup.gameweek, withMatch[0].number);
  assert.match(lineup.title, /pas encore validée/);
  assert.equal((await call('GET', '/api/me/deadlines', tokens[2])).json.deadlines.length, 0);

  // Clôture de la journée → chaque manager reçoit son résultat (une seule fois même si recalculée)
  const gw = withMatch[0].number;
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [new Date(Date.now() - 50 * 3600_000).toISOString(), gw]);
  await call('POST', '/api/admin/stats/simulate', undefined, { gameweek: gw }, admin);
  assert.equal((await call('POST', `/api/leagues/${league.id}/close-gameweek`, tokens[0], { gameweek: gw })).status, 200);
  assert.equal((await call('POST', `/api/leagues/${league.id}/close-gameweek`, tokens[0], { gameweek: gw })).status, 200);
  for (const t of [tokens[0], tokens[1]]) {
    const res = (await call('GET', '/api/me/notifications', t)).json.items.filter((i: { kind: string }) => i.kind === 'gameweek_result');
    assert.equal(res.length, 1, 'pas de doublon');
    assert.match(res[0].title, new RegExp(`^J${gw} : `));
    assert.match(res[0].link, new RegExp(`^/match/${league.id}/\\d+$`));
  }
  const cal2 = (await call('GET', `/api/leagues/${league.id}/calendar`, tokens[0])).json;
  const played = cal2.gameweeks.find((g: { number: number }) => g.number === gw);
  assert.equal(played.status, 'played');
  assert.equal(played.match.played, true);
  assert.ok(['W', 'L', 'D'].includes(played.match.result));
  void ids;
});

test('écran planté : noté dans le journal de l’admin', async () => {
  const { db, call, tokens } = await setup();
  const body = { message: 'TypeError : boum', screen: '/jeux/quiz', version: 'web 1.0.0' };
  assert.equal((await call('POST', '/api/plantage', undefined, body)).status, 401);
  assert.equal((await call('POST', '/api/plantage', tokens[0], body)).status, 200);
  const row = get<{ target: string; details: string }>(db, "SELECT target, details FROM audit_log WHERE type = 'erreur'")!;
  assert.deepEqual({ ...row }, { target: '/jeux/quiz', details: 'TypeError : boum (web 1.0.0)' });
  for (let i = 0; i < 9; i++) await call('POST', '/api/plantage', tokens[0], body);
  assert.equal((await call('POST', '/api/plantage', tokens[0], body)).status, 429);
});

test('appli : aucun écran ne porte le nom du dossier /jouer (son lien ramènerait à l’accueil)', () => {
  const screens = readdirSync(new URL('../../mobile/src/app', import.meta.url), { recursive: true }) as string[];
  assert.ok(screens.includes('parties.tsx'));
  assert.deepEqual(screens.filter((f) => /^jouer(\.|\/|$)/.test(f)), []);
});
