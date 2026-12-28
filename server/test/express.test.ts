// Jouer tout de suite : compo auto, draft, bots, horloge du mercato, partie express, ligues ouvertes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { all, type Db, get, openDb, run } from '../src/db.ts';
import { autoLineup } from '../src/rules/autoLineup.ts';
import { type Position, RULES, SLOT_POSITIONS } from '../src/rules/constants.ts';
import { calendar } from '../src/rules/fixtures.ts';
import { tickLineups, tickMercato } from '../src/services/clock.ts';
import { SQUAD_SIZE } from '../src/services/draft.ts';
import { nextDeadline } from '../src/services/mercato.ts';
import { seedDemoPlayers, seedGameweeks } from '../src/seed.ts';

let address = 0;
async function setup() {
  const ip = `10.0.0.${++address}`; // une adresse par test : l'anti-abus compte les inscriptions par adresse
  const db = openDb(':memory:');
  seedGameweeks(db);
  seedDemoPlayers(db);
  const app = buildApp({ db });
  async function call(method: string, url: string, token?: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await app.inject({ method: method as 'GET', url, headers: { 'cf-connecting-ip': ip, ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) }, payload: body as object | undefined });
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
  }
  const tokens: string[] = [];
  for (const u of ['alice', 'bruno', 'carla']) tokens.push((await call('POST', '/api/auth/register', undefined, { username: u, password: 'motdepasse', acceptTerms: true })).json.token);
  return { db, call, tokens };
}

const rosterSizes = (db: Db, league: number) =>
  all<{ n: number; budget: number }>(db, 'SELECT (SELECT COUNT(*) FROM league_rosters r WHERE r.member_id = m.id) AS n, m.budget_remaining AS budget FROM league_members m WHERE m.league_id = ? ORDER BY m.id', [league]);

const startGameweek = (db: Db, n: number, hoursAgo = 1) => run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [new Date(Date.now() - hoursAgo * 3600_000).toISOString(), n]);

test('compo auto : le meilleur XV, chacun à un poste permis, banc équilibré', () => {
  const squad: { id: number; position: Position; value: number }[] = [];
  const need: [Position, number][] = [['PIL', 4], ['TAL', 2], ['2L', 3], ['3L', 4], ['DM', 2], ['DO', 2], ['CEN', 3], ['AIL', 2], ['ARR', 1]];
  for (const [position, n] of need) for (let i = 0; i < n; i++) squad.push({ id: squad.length + 1, position, value: 7 - i });
  const slots = autoLineup(squad);
  const by = new Map(squad.map((p) => [p.id, p]));
  for (let s = 1; s <= 15; s++) {
    assert.ok(slots[s], `n°${s} rempli`);
    assert.ok(SLOT_POSITIONS[s].includes(by.get(slots[s]!)!.position), `n°${s} au bon poste`);
  }
  assert.equal(new Set(Object.values(slots)).size, 23, 'personne en double');
  assert.equal(by.get(slots[9]!)!.value, 7, 'le meilleur demi de mêlée joue');
  const bench = [16, 17, 18, 19, 20, 21, 22, 23].map((s) => by.get(slots[s]!)!.position);
  assert.equal(bench.filter((p) => ['PIL', 'TAL', '2L', '3L'].includes(p)).length, 5, 'cinq avants sur le banc');

  // Les places déjà prises ne bougent pas, un poste sans joueur possible reste vide.
  const worst = squad.find((p) => p.position === 'DM' && p.value === 6)!;
  assert.equal(autoLineup(squad, { 9: worst.id })[9], worst.id);
  assert.equal(autoLineup(squad.filter((p) => p.position !== 'DM'))[9], undefined);
  assert.deepEqual(autoLineup([]), {});
});

test('calendrier : autant de tours que possible, jusqu’à 14 journées', () => {
  const ids = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  const shape = (n: number, available: number, short = false) => {
    const c = calendar(ids(n), available, short);
    return [c.rounds, c.legs, c.pairings.length];
  };
  assert.deepEqual(shape(8, 26), [14, 2, 56]);
  assert.deepEqual(shape(2, 14), [14, 14, 14]);
  assert.deepEqual(shape(4, 14), [12, 4, 24]);
  assert.deepEqual(shape(8, 9), [7, 1, 28], 'un seul tour s’il manque des journées');
  assert.deepEqual(shape(8, 5), [5, 0, 20], 'tour écourté en fin de saison');
  assert.deepEqual(shape(2, 14, true), [2, 2, 2]);
  const { pairings } = calendar(ids(4), 14);
  for (let r = 1; r <= 12; r++) assert.equal(new Set(pairings.filter((p) => p.round === r).flatMap((p) => [p.home, p.away])).size, 4, 'chacun joue à chaque journée');
  const homes = pairings.filter((p) => p.home === 1).length;
  assert.equal(homes, 6, 'autant à domicile qu’à l’extérieur');
});

test('partie express : ligue, bots, effectifs et saison en un appel', async () => {
  const { db, call, tokens } = await setup();
  assert.equal((await call('POST', '/api/leagues/quick', undefined, { teamName: 'X' })).status, 401);
  const r = await call('POST', '/api/leagues/quick', tokens[0], { teamName: 'Les Mordus', opponents: 7 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.rounds, 14);
  assert.ok(r.json.star.player);
  assert.equal(r.json.name, 'La ligue d’alice');
  const d = (await call('GET', `/api/leagues/${r.json.id}`, tokens[0])).json;
  assert.equal(d.members.length, 8);
  assert.equal(d.members.filter((m: { is_bot: number }) => m.is_bot).length, 7);
  for (const m of rosterSizes(db, r.json.id)) {
    assert.equal(m.n, SQUAD_SIZE);
    assert.ok(m.budget >= RULES.DEFAULT_BUDGET * 0.15 && m.budget < RULES.DEFAULT_BUDGET, `budget restant ${m.budget}`);
  }
  // Proposition de compo complète, et journée jouée sans rien valider.
  const gw = (await call('GET', `/api/leagues/${r.json.id}/lineup`, tokens[0])).json.gameweek.number;
  const s = (await call('GET', `/api/leagues/${r.json.id}/lineup/suggestion?gameweek=${gw}`, tokens[0])).json.slots;
  assert.equal(Object.keys(s).length, 23);
  assert.equal(all(db, 'SELECT 1 FROM weekly_lineups').length, 0, 'rien n’est posé avant le coup d’envoi');
  startGameweek(db, gw);
  assert.equal(tickLineups(db), 8, 'toutes les compos posées au coup d’envoi');
  assert.equal(tickLineups(db), 0, 'une seule fois');
  await call('POST', '/api/admin/stats/simulate', undefined, { gameweek: gw }, { 'x-admin-key': 'dev-admin' });
  const closed = await call('POST', `/api/leagues/${r.json.id}/close-gameweek`, tokens[0], { gameweek: gw });
  assert.equal(closed.status, 200, JSON.stringify(closed.json));
  const rows = (await call('GET', `/api/leagues/${r.json.id}`, tokens[0])).json.standings as { played: number; points_for: number }[];
  assert.ok(rows.every((x) => x.played === 1));
  assert.ok(rows.some((x) => x.points_for > 0));
  // Un numéro à partir de la deuxième ligue du même manager.
  assert.equal((await call('POST', '/api/leagues/quick', tokens[0], { teamName: 'Les Mordus', opponents: 1 })).json.name, 'La ligue d’alice 2');
  assert.equal((await call('POST', '/api/leagues/quick', tokens[1], { teamName: 'Les Mordus', opponents: 1 })).json.name, 'La ligue de bruno');
});

test('un pote prend la place du premier bot, et un bot remplace celui qui s’en va', async () => {
  const { db, call, tokens } = await setup();
  const q = (await call('POST', '/api/leagues/quick', tokens[0], { teamName: 'Les Mordus', opponents: 3 })).json;
  const before = all<{ id: number }>(db, 'SELECT id FROM league_members WHERE league_id = ? ORDER BY id', [q.id]).map((m) => m.id);
  assert.equal((await call('POST', '/api/leagues/join', tokens[1], { code: q.invite_code, teamName: 'Les Bruns' })).status, 200);
  const mine = get<{ id: number; is_bot: number; n: number }>(db, 'SELECT m.id, m.is_bot, (SELECT COUNT(*) FROM league_rosters r WHERE r.member_id = m.id) AS n FROM league_members m WHERE m.league_id = ? AND m.team_name = ?', [q.id, 'Les Bruns'])!;
  assert.ok(before.includes(mine.id), 'il reprend une équipe existante');
  assert.deepEqual([mine.is_bot, mine.n], [0, SQUAD_SIZE]);

  // Le président s'en va : la présidence passe à l'autre manager, un bot garde l'équipe.
  const left = (await call('POST', `/api/leagues/${q.id}/quitter`, tokens[0])).json;
  assert.deepEqual(left, { left: true, deleted: false });
  assert.equal((await call('GET', `/api/leagues/${q.id}`, tokens[0])).status, 403);
  assert.equal(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_members WHERE league_id = ? AND is_bot = 1', [q.id])!.n, 3);
  assert.equal(get<{ u: string }>(db, 'SELECT u.username AS u FROM leagues l JOIN users u ON u.id = l.owner_id WHERE l.id = ?', [q.id])!.u, 'bruno');
  // Le dernier manager ferme la ligue.
  assert.deepEqual((await call('POST', `/api/leagues/${q.id}/quitter`, tokens[1])).json, { left: true, deleted: true });
  assert.equal(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_members')!.n, 0);
});

test('mercato avec bots : ajout, retrait, draft, enchères des bots, saison complétée', async () => {
  const { db, call, tokens } = await setup();
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Test', teamName: 'Les A' })).json;
  const base = `/api/leagues/${league.id}`;
  await call('POST', '/api/leagues/join', tokens[1], { code: league.invite_code, teamName: 'Les B' });
  assert.equal((await call('POST', `${base}/bots`, tokens[1], { count: 1 })).status, 403, 'réservé au président');
  assert.equal((await call('POST', `${base}/bots`, tokens[0], { count: 7 })).status, 400, 'pas plus que les places libres');
  assert.equal((await call('POST', `${base}/bots`, tokens[0], { count: 2 })).json.added.length, 2);
  const bot = (await call('GET', base, tokens[0])).json.members.find((m: { is_bot: number }) => m.is_bot);
  assert.equal((await call('DELETE', `${base}/bots/${bot.id}`, tokens[0])).status, 200);
  const human = (await call('GET', base, tokens[0])).json.members.find((m: { is_bot: number }) => !m.is_bot);
  assert.equal((await call('DELETE', `${base}/bots/${human.id}`, tokens[0])).status, 404, 'on ne retire pas un vrai manager');

  const r = await call('POST', `${base}/mercato/resolve`, tokens[0]);
  assert.equal(r.status, 200);
  assert.ok(rosterSizes(db, league.id)[2].n >= 5, 'le bot a recruté');
  assert.equal(rosterSizes(db, league.id)[0].n, 0);

  // Lancement à 3 : un bot complète, les effectifs aussi.
  assert.equal((await call('POST', `${base}/start`, tokens[0])).status, 400, 'nombre impair sans option');
  const s = await call('POST', `${base}/start`, tokens[0], { bots: true, complete: true });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  const sizes = rosterSizes(db, league.id);
  assert.equal(sizes.length, 4);
  for (const m of sizes) assert.ok(m.n >= SQUAD_SIZE && m.n <= RULES.MAX_ROSTER && m.budget >= 0, JSON.stringify(m));
  assert.equal(new Set(all<{ p: number }>(db, 'SELECT player_id AS p FROM league_rosters WHERE league_id = ?', [league.id]).map((x) => x.p)).size, sizes.reduce((a, m) => a + m.n, 0));
  assert.equal((await call('POST', `${base}/draft`, tokens[0])).status, 400, 'plus de draft une fois la saison lancée');
});

test('draft express : complète sans dépasser le budget ni voler de joueur', async () => {
  const { db, call, tokens } = await setup();
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Test', teamName: 'Les A' })).json;
  const base = `/api/leagues/${league.id}`;
  await call('POST', '/api/leagues/join', tokens[1], { code: league.invite_code, teamName: 'Les B' });
  const star = get<{ id: number; price: number }>(db, "SELECT id, price FROM real_players WHERE position = 'DO' ORDER BY price DESC LIMIT 1")!;
  await call('POST', `${base}/bids`, tokens[0], { playerId: star.id, amount: 470 });
  await call('POST', `${base}/mercato/resolve`, tokens[0]);
  const d = await call('POST', `${base}/draft`, tokens[0]);
  assert.equal(d.status, 200, JSON.stringify(d.json));
  const [a, b] = rosterSizes(db, league.id);
  assert.deepEqual([a.n, b.n], [SQUAD_SIZE, SQUAD_SIZE]);
  assert.ok(a.budget >= 0 && b.budget >= 0);
  assert.equal(get<{ m: number }>(db, 'SELECT member_id AS m FROM league_rosters WHERE player_id = ?', [star.id])!.m, get<{ id: number }>(db, "SELECT id FROM league_members WHERE team_name = 'Les A'")!.id);
  assert.equal((await call('POST', `${base}/draft`, tokens[0])).status, 400, 'déjà complet');
});

test('mercato à l’horloge : clos à l’échéance, prolongé sans enchère, même heure chaque jour', async () => {
  const { db, call, tokens } = await setup();
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Test', teamName: 'Les A' })).json;
  const base = `/api/leagues/${league.id}`;
  await call('POST', '/api/leagues/join', tokens[1], { code: league.invite_code, teamName: 'Les B' });
  assert.equal((await call('PUT', `${base}/clock`, tokens[1], { hours: 24 })).status, 403);
  assert.equal((await call('PUT', `${base}/clock`, tokens[0], { hours: 5 })).status, 400);
  const set = (await call('PUT', `${base}/clock`, tokens[0], { hours: 24 })).json;
  assert.ok(new Date(set.deadline).getTime() > Date.now() + 23 * 3600_000);
  assert.ok((await call('GET', '/api/me/deadlines', tokens[1])).json.deadlines.some((x: { kind: string }) => x.kind === 'mercato'));
  assert.equal(tickMercato(db), 0, 'pas avant l’heure');

  const past = () => run(db, 'UPDATE leagues SET mercato_deadline = ? WHERE id = ?', [new Date(Date.now() - 60_000).toISOString(), league.id]);
  const round = () => get<{ r: number; d: string }>(db, 'SELECT mercato_round AS r, mercato_deadline AS d FROM leagues WHERE id = ?', [league.id])!;
  past();
  assert.equal(tickMercato(db), 0);
  assert.equal(round().r, 1, 'personne n’a misé : le tour est prolongé');
  assert.ok(round().d > new Date().toISOString());

  const p = get<{ id: number; price: number }>(db, 'SELECT id, price FROM real_players ORDER BY id LIMIT 1')!;
  await call('POST', `${base}/bids`, tokens[1], { playerId: p.id, amount: p.price });
  past();
  assert.equal(tickMercato(db), 1);
  assert.equal(round().r, 2);
  assert.equal(rosterSizes(db, league.id)[1].n, 1);

  const now = Date.parse('2027-01-10T20:00:30.000Z');
  assert.equal(nextDeadline(24, '2027-01-10T20:00:00.000Z', now), '2027-01-11T20:00:00.000Z');
  assert.equal(nextDeadline(24, '2027-01-07T20:00:00.000Z', now), '2027-01-11T20:00:00.000Z', 'serveur éteint : pas de rafale');
  assert.equal(nextDeadline(0, '2027-01-07T20:00:00.000Z', now), null);
});

test('oubli de compo : la dernière est reprise et les trous sont comblés', async () => {
  const { db, call, tokens } = await setup();
  const q = (await call('POST', '/api/leagues/quick', tokens[0], { teamName: 'Les Mordus', opponents: 1 })).json;
  const base = `/api/leagues/${q.id}`;
  const l = (await call('GET', `${base}/lineup`, tokens[0])).json;
  const gw = l.gameweek.number;
  const slots = (await call('GET', `${base}/lineup/suggestion?gameweek=${gw}`, tokens[0])).json.slots;
  const sold = slots[1];
  const only = { 1: slots[1], 9: slots[9], 10: slots[10] };
  assert.equal((await call('PUT', `${base}/lineup`, tokens[0], { gameweek: gw, slots: only, card: null })).status, 200);
  startGameweek(db, gw, 30);
  assert.equal(tickLineups(db), 1, 'seul le bot est complété');
  const me = get<{ id: number }>(db, "SELECT id FROM league_members WHERE team_name = 'Les Mordus'")!.id;
  assert.deepEqual(JSON.parse(get<{ s: string }>(db, 'SELECT slots AS s FROM weekly_lineups WHERE member_id = ?', [me])!.s), only, 'une compo validée n’est jamais touchée');
  run(db, 'DELETE FROM league_rosters WHERE member_id = ? AND player_id = ?', [me, sold]);
  startGameweek(db, gw + 1);
  tickLineups(db);
  const auto = get<{ s: string; a: number }>(db, 'SELECT slots AS s, auto AS a FROM weekly_lineups WHERE member_id = ? AND gameweek = ?', [me, gw + 1])!;
  const next = JSON.parse(auto.s);
  assert.equal(auto.a, 1);
  assert.deepEqual([next[9], next[10]], [only[9], only[10]], 'les choix du manager restent');
  assert.ok(next[1] && next[1] !== sold, 'le joueur parti est remplacé');
  assert.ok([2, 3, 4, 5, 6, 7, 8, 11, 12, 13, 14, 15].every((s) => next[s]), 'les trous sont comblés');
});

test('ligues ouvertes : visibles, rejointes sans code, refermées', async () => {
  const { call, tokens } = await setup();
  const q = (await call('POST', '/api/leagues/quick', tokens[0], { teamName: 'Les Mordus', opponents: 1 })).json;
  assert.deepEqual((await call('GET', '/api/leagues/ouvertes', tokens[1])).json.leagues, []);
  assert.equal((await call('POST', `/api/leagues/${q.id}/rejoindre`, tokens[1], { teamName: 'Les B' })).status, 404);
  assert.equal((await call('PUT', `/api/leagues/${q.id}/ouverte`, tokens[1], { open: true })).status, 403);
  await call('PUT', `/api/leagues/${q.id}/ouverte`, tokens[0], { open: true });
  assert.deepEqual((await call('GET', '/api/leagues/ouvertes', tokens[0])).json.leagues, [], 'pas la mienne');
  const [l] = (await call('GET', '/api/leagues/ouvertes', tokens[1])).json.leagues;
  assert.deepEqual([l.id, l.managers, l.bots, l.places, l.owner], [q.id, 1, 1, 1, 'alice']);
  assert.equal((await call('POST', `/api/leagues/${q.id}/rejoindre`, tokens[1], { teamName: 'Les B' })).status, 200);
  assert.deepEqual((await call('GET', '/api/leagues/ouvertes', tokens[2])).json.leagues, [], 'plus de place');
  assert.equal((await call('POST', `/api/leagues/${q.id}/rejoindre`, tokens[2], { teamName: 'Les C' })).status, 400);
});

test('échanges avec un bot : il répond tout de suite, sans se faire avoir', async () => {
  const { db, call, tokens } = await setup();
  const q = (await call('POST', '/api/leagues/quick', tokens[0], { teamName: 'Les Mordus', opponents: 1 })).json;
  const [me, bot] = all<{ id: number }>(db, 'SELECT id FROM league_members WHERE league_id = ? ORDER BY is_bot', [q.id]).map((m) => m.id);
  const wing = (memberId: number) =>
    get<{ id: number }>(db, "SELECT p.id FROM league_rosters r JOIN real_players p ON p.id = r.player_id WHERE r.member_id = ? AND p.position = 'AIL' ORDER BY p.id", [memberId])!.id;
  const swap = async (mine: number, his: number, cash = 0) => {
    const [a, b] = [wing(me), wing(bot)];
    run(db, 'UPDATE real_players SET price = ? WHERE id = ?', [mine, a]);
    run(db, 'UPDATE real_players SET price = ? WHERE id = ?', [his, b]);
    const r = await call('POST', `/api/leagues/${q.id}/trades`, tokens[0], { toMemberId: bot, offeredPlayerIds: [a], requestedPlayerIds: [b], cash });
    return { ...r, a, b };
  };
  const owner = (playerId: number) => get<{ m: number }>(db, 'SELECT member_id AS m FROM league_rosters WHERE league_id = ? AND player_id = ?', [q.id, playerId])!.m;

  const low = await swap(5, 60);
  assert.equal(low.status, 200, JSON.stringify(low.json));
  assert.equal(low.json.status, 'refused');
  assert.match(low.json.reply, /vaut bien mieux que ça/);
  assert.equal(owner(low.b), bot);

  const close = await swap(30, 40);
  assert.equal(close.json.status, 'refused');
  const missing = Number(/environ (\d+) de budget/.exec(close.json.reply)![1]);
  const deal = await swap(30, 40, missing);
  assert.equal(deal.json.status, 'accepted', deal.json.reply);
  assert.deepEqual([owner(deal.a), owner(deal.b)], [bot, me]);

  // Il garde de quoi aligner une équipe, et ne fait pas affaire toute la semaine avec le même manager.
  const arr = get<{ id: number }>(db, "SELECT p.id FROM league_rosters r JOIN real_players p ON p.id = r.player_id WHERE r.member_id = ? AND p.position = 'ARR'", [bot])!.id;
  run(db, "DELETE FROM league_rosters WHERE member_id = ? AND player_id <> ? AND player_id IN (SELECT id FROM real_players WHERE position = 'ARR')", [bot, arr]);
  const last = await call('POST', `/api/leagues/${q.id}/trades`, tokens[0], { toMemberId: bot, offeredPlayerIds: [wing(me)], requestedPlayerIds: [arr], cash: 0 });
  assert.match(last.json.reply, /plus assez de monde.*arrière/);
  assert.equal((await swap(50, 40)).json.status, 'accepted');
  assert.match((await swap(60, 40)).json.reply, /cette semaine/);
});
