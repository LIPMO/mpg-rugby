// v0.4 Compo & matchs : modèles, avertissements, statut adverse (sans fuite), face-à-face, feuille de match, réactions.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { all, openDb, run } from '../src/db.ts';
import { type Position, SLOT_POSITIONS } from '../src/rules/constants.ts';
import { computeMatch, type PlayerInfo, type PlayerStats } from '../src/rules/scoring.ts';
import { computeWarnings, matchStory } from '../src/services/matchs.ts';
import { seedDemoPlayers, seedGameweeks } from '../src/seed.ts';

async function setup() {
  const db = openDb(':memory:');
  seedGameweeks(db);
  seedDemoPlayers(db);
  const app = buildApp({ db });
  async function call(method: string, url: string, token?: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await app.inject({ method: method as 'GET', url, headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) }, payload: body as object | undefined });
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null, raw: res.body };
  }
  const tokens: string[] = [];
  for (const u of ['alice', 'bruno', 'zorro']) {
    tokens.push((await call('POST', '/api/auth/register', undefined, { username: u, password: 'motdepasse', acceptTerms: true })).json.token);
  }
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Test', teamName: 'Les A' })).json;
  await call('POST', '/api/leagues/join', tokens[1], { code: league.invite_code, teamName: 'Les B' });
  const pool = all<{ id: number; position: string; price: number }>(db, 'SELECT id, position, price FROM real_players ORDER BY price');
  const need: Record<string, number> = { PIL: 3, TAL: 2, '2L': 3, '3L': 4, DM: 2, DO: 2, CEN: 3, AIL: 2, ARR: 2 };
  const byPos = new Map<string, { id: number; price: number }[]>();
  for (const p of pool) byPos.set(p.position, [...(byPos.get(p.position) ?? []), p]);
  for (const t of tokens.slice(0, 2)) {
    for (const [pos, n] of Object.entries(need)) {
      for (let k = 0; k < n; k++) {
        const p = byPos.get(pos)!.shift()!;
        await call('POST', `/api/leagues/${league.id}/bids`, t, { playerId: p.id, amount: p.price });
      }
    }
  }
  assert.equal((await call('POST', `/api/leagues/${league.id}/mercato/resolve`, tokens[0])).status, 200);
  assert.equal((await call('POST', `/api/leagues/${league.id}/start`, tokens[0])).status, 200);
  return { db, app, call, tokens, league };
}

function fullSlots(roster: { id: number; position: string }[]) {
  const rest = [...roster];
  const slots: Record<string, number> = {};
  for (const s of [9, 1, 3, 2, 4, 5, 6, 7, 8, 11, 14, 15, 12, 13, 10]) {
    const idx = rest.findIndex((p) => SLOT_POSITIONS[s].includes(p.position as never));
    if (idx >= 0) slots[s] = rest.splice(idx, 1)[0].id;
  }
  rest.slice(0, 8).forEach((p, i) => (slots[16 + i] = p.id));
  return slots;
}

test('compo : modèles, avertissements, statut adverse sans fuite, face-à-face, feuille de match et réactions', async () => {
  const { db, call, tokens, league } = await setup();
  const [alice, bruno, zorro] = tokens;
  const L = `/api/leagues/${league.id}`;

  // ---------- Modèles ----------
  const lineupA = (await call('GET', `${L}/lineup`, alice)).json;
  const slotsA = fullSlots(lineupA.roster);
  let list = (await call('POST', `${L}/lineup/templates`, alice, { name: 'XV type', slots: slotsA })).json;
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].slots, Object.fromEntries(Object.entries(slotsA).map(([k, v]) => [k, v])));
  // Même nom = mise à jour, pas de doublon
  list = (await call('POST', `${L}/lineup/templates`, alice, { name: 'XV type', slots: { 1: slotsA[1] } })).json;
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].slots, { 1: slotsA[1] });
  for (const n of ['B', 'C', 'D', 'E']) assert.equal((await call('POST', `${L}/lineup/templates`, alice, { name: n, slots: {} })).status, 200);
  const sixth = await call('POST', `${L}/lineup/templates`, alice, { name: 'F', slots: {} });
  assert.equal(sixth.status, 400, '5 modèles maximum');
  assert.match(sixth.json.error, /5 modèles/);
  assert.equal((await call('POST', `${L}/lineup/templates`, alice, { name: '  ', slots: {} })).status, 400, 'nom obligatoire');
  // Un joueur d'un autre manager ne peut pas entrer dans mon modèle
  const lineupB = (await call('GET', `${L}/lineup`, bruno)).json;
  assert.equal((await call('POST', `${L}/lineup/templates`, alice, { name: 'B', slots: { 1: lineupB.roster[0].id } })).status, 400);
  // Isolation : Bruno ne voit ni ne supprime les modèles d'Alice ; un non-membre est refusé
  assert.equal((await call('GET', `${L}/lineup/templates`, bruno)).json.length, 0);
  assert.equal((await call('DELETE', `${L}/lineup/templates/${list[0].id}`, bruno)).status, 404);
  assert.equal((await call('GET', `${L}/lineup/templates`, zorro)).status, 403);
  list = (await call('DELETE', `${L}/lineup/templates/${list[0].id}`, alice)).json;
  assert.equal(list.length, 4);

  // ---------- Avertissements ----------
  const empty = (await call('POST', `${L}/lineup/check`, alice, { slots: {} })).json.warnings.map((w: { code: string }) => w.code);
  assert.ok(empty.includes('empty_slots') && empty.includes('bench_incomplete') && empty.includes('bench_forwards'));
  const starter = slotsA[9];
  run(db, 'UPDATE real_players SET unavailable = 1 WHERE id = ?', [starter]);
  const w = (await call('POST', `${L}/lineup/check`, alice, { slots: slotsA })).json.warnings;
  const unav = w.find((x: { code: string }) => x.code === 'unavailable');
  assert.ok(unav, 'joueur indisponible signalé');
  assert.ok(!w.some((x: { code: string }) => x.code === 'empty_slots'), 'XV complet');
  run(db, 'UPDATE real_players SET unavailable = 0 WHERE id = ?', [starter]);
  assert.equal((await call('POST', `${L}/lineup/check`, zorro, { slots: {} })).status, 403);

  // ---------- Statut adverse : « enregistrée ou pas », jamais la compo ni la carte ----------
  const gw = lineupA.gameweek.number;
  let ins = (await call('GET', `${L}/lineup/insights?gameweek=${gw}`, alice)).json;
  assert.equal(ins.opponent.team, 'Les B');
  assert.equal(ins.opponent.lineupSaved, false);
  assert.equal(ins.locked, false);
  assert.ok(ins.lockAt);
  const slotsB = fullSlots(lineupB.roster);
  assert.equal((await call('PUT', `${L}/lineup`, bruno, { gameweek: gw, slots: slotsB, card: 'bus' })).status, 200);
  const insRes = await call('GET', `${L}/lineup/insights?gameweek=${gw}`, alice);
  ins = insRes.json;
  assert.equal(ins.opponent.lineupSaved, true);
  for (const pid of Object.values(slotsB)) assert.ok(!insRes.raw.includes(`:${pid},`) && !insRes.raw.includes(`:${pid}}`), 'aucun joueur adverse');
  assert.ok(!insRes.raw.includes('bus'), 'carte adverse cachée');
  const fixtureId = ins.fixtureId as number;
  const extrasRes = await call('GET', `${L}/fixtures/${fixtureId}/extras`, alice);
  const bIsHome = lineupA.fixture.home_team === 'Les B';
  assert.deepEqual(extrasRes.json.lineupStatus, { home: bIsHome, away: !bIsHome });
  assert.ok(!extrasRes.raw.includes('bus'));
  assert.equal(extrasRes.json.reactions, null);
  const detail = (await call('GET', `${L}/fixtures/${fixtureId}`, alice)).json;
  assert.equal(detail.preview, null, 'compo adverse invisible avant le coup d’envoi');
  assert.equal((await call('GET', `${L}/fixtures/${fixtureId}/extras`, zorro)).status, 403);
  assert.equal((await call('GET', `${L}/lineup/insights?gameweek=${gw}`, zorro)).status, 403);

  // Réaction impossible avant la fin du match
  assert.equal((await call('PUT', `${L}/fixtures/${fixtureId}/reaction`, alice, { emoji: '🔥' })).status, 400);

  // ---------- Match joué ----------
  assert.equal((await call('PUT', `${L}/lineup`, alice, { gameweek: gw, slots: slotsA, card: 'chistera' })).status, 200);
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [new Date(Date.now() - 3600_000).toISOString(), gw]);
  await call('POST', '/api/admin/stats/simulate', undefined, { gameweek: gw }, { 'x-admin-key': 'dev-admin' });
  assert.equal((await call('POST', `${L}/close-gameweek`, alice, { gameweek: gw })).status, 200);
  const ex = (await call('GET', `${L}/fixtures/${fixtureId}/extras`, alice)).json;
  assert.equal(ex.lineupStatus, null);
  assert.ok(ex.story.motm, 'homme du match');
  assert.equal(ex.story.cards.length, 2, 'effet des deux cartes');
  assert.equal(ex.headToHead.matches.length, 0, 'le match lui-même est exclu du face-à-face');

  // Réactions : un choix par manager, modifiable, retirable
  let r = (await call('PUT', `${L}/fixtures/${fixtureId}/reaction`, alice, { emoji: '🔥' })).json;
  assert.equal(r.counts['🔥'], 1);
  assert.equal(r.mine, '🔥');
  r = (await call('PUT', `${L}/fixtures/${fixtureId}/reaction`, bruno, { emoji: '🔥' })).json;
  assert.equal(r.counts['🔥'], 2);
  r = (await call('PUT', `${L}/fixtures/${fixtureId}/reaction`, alice, { emoji: '🍺' })).json;
  assert.deepEqual([r.counts['🔥'], r.counts['🍺'], r.mine], [1, 1, '🍺']);
  r = (await call('PUT', `${L}/fixtures/${fixtureId}/reaction`, alice, { emoji: null })).json;
  assert.deepEqual([r.counts['🍺'], r.mine], [0, null]);
  assert.equal((await call('PUT', `${L}/fixtures/${fixtureId}/reaction`, alice, { emoji: '💩' })).status, 400);
  assert.equal((await call('PUT', `${L}/fixtures/${fixtureId}/reaction`, zorro, { emoji: '🔥' })).status, 403);
  assert.equal((await call('GET', `${L}/fixtures/${fixtureId}/extras`, bruno)).json.reactions.mine, '🔥');

  // Face-à-face visible depuis la journée suivante (à 2, on rejoue le même adversaire)
  const next = (await call('GET', `${L}/lineup`, alice)).json.gameweek.number;
  assert.notEqual(next, gw);
  const h2h = (await call('GET', `${L}/lineup/insights?gameweek=${next}`, alice)).json.headToHead;
  assert.equal(h2h.matches.length, 1);
  assert.equal(h2h.wins + h2h.draws + h2h.losses, 1);
  assert.equal(h2h.team, 'Les A');
});

test('avertissements : fonction pure', () => {
  const pos = new Map<number, { position: Position; name: string }>();
  const positions: Position[] = ['PIL', 'TAL', 'PIL', '2L', '2L', '3L', '3L', '3L', 'DM', 'DO', 'AIL', 'CEN', 'CEN', 'AIL', 'ARR'];
  positions.forEach((p, i) => pos.set(i + 1, { position: p, name: `J${i + 1}` }));
  // Banc : 1 avant, 7 trois-quarts
  const benchPos: Position[] = ['PIL', 'DM', 'DO', 'CEN', 'AIL', 'ARR', 'AIL', 'CEN'];
  benchPos.forEach((p, i) => pos.set(16 + i, { position: p, name: `R${i}` }));
  const slots = Object.fromEntries([...pos.keys()].map((id) => [String(id), id]));
  const codes = computeWarnings(slots, pos, new Map([[3, 'blessé']])).map((w) => w.code);
  assert.deepEqual(codes.sort(), ['bench_forwards', 'unavailable']);
  const msg = computeWarnings(slots, pos, new Map([[3, 'blessé']])).find((w) => w.code === 'unavailable')!.message;
  assert.match(msg, /J3 \(blessé\)/);
});

test('feuille de match : remplacements expliqués, essais virtuels, cartes, homme du match', () => {
  const db = openDb(':memory:');
  seedGameweeks(db);
  seedDemoPlayers(db);
  const rows = all<{ id: number; first_name: string; last_name: string; position: Position }>(db, 'SELECT id, first_name, last_name, position FROM real_players ORDER BY id');
  const players = new Map<number, PlayerInfo>(rows.map((r) => [r.id, { id: r.id, name: `${r.first_name} ${r.last_name}`, position: r.position }]));
  const take = (pos: Position, skip = 0) => rows.filter((r) => r.position === pos)[skip].id;
  const stats = new Map<number, PlayerStats>();
  const st = (id: number, rating: number, extra: Partial<PlayerStats> = {}) => {
    stats.set(id, { minutes: 80, rating, tries: 0, conversions: 0, penalties: 0, dropGoals: 0, ...extra });
    run(db, 'INSERT INTO real_match_stats (player_id, gameweek, minutes, rating) VALUES (?, 1, 80, ?)', [id, rating]);
  };
  // Domicile : pilier absent (remplacé), 2e ligne à 5,0 remplacée grâce au coaching, ailier à 8,5 (essai virtuel)
  const home: Record<number, number> = {
    1: take('PIL', 0), 2: take('TAL', 0), 3: take('PIL', 1), 4: take('2L', 0), 5: take('2L', 1), 6: take('3L', 0), 7: take('3L', 1), 8: take('3L', 2),
    11: take('AIL', 0), 16: take('PIL', 2), 17: take('2L', 2),
  };
  for (const s of [2, 3, 5, 6, 7, 8, 16]) st(home[s], 6);
  st(home[4], 5);
  st(home[11], 8.5);
  st(home[17], 6.5);
  const away: Record<number, number> = { 1: take('PIL', 3), 11: take('AIL', 1) };
  st(away[1], 6);
  st(away[11], 6, { tries: 1 });
  const result = computeMatch({ slots: home, card: 'coaching_50' }, { slots: away, card: 'carton_orange' }, players, stats);
  const story = matchStory(db, 1, result);
  const subs = story.substitutions.filter((s) => s.side === 'home');
  assert.equal(subs.length, 2);
  assert.equal(subs.find((s) => s.slot === 1)!.reason, 'absent');
  assert.match(subs.find((s) => s.slot === 1)!.text, /n'a pas joué/);
  const s4 = subs.find((s) => s.slot === 4)!;
  assert.equal(s4.reason, 'note');
  assert.match(s4.text, /a pris 5, sous le seuil de 5,5/);
  const coaching = story.cards.find((c) => c.side === 'home')!;
  assert.match(coaching.text, /1 remplacement déclenché/);
  const carton = story.cards.find((c) => c.side === 'away')!;
  assert.match(carton.text, /8,5 à 7/);
  // 8,5 − 1,5 = 7 : plus d'essai virtuel pour l'ailier
  assert.equal(story.virtualTries.length, 0);
  assert.match(carton.text, /essai virtuel envolé/);
  assert.equal(story.motm!.side, 'away', 'l’auteur du seul essai est l’homme du match');
});
