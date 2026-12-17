// v0.4 Mercato & échanges : liste de souhaits, filtres/tris, forme, comparateur, budget détaillé,
// historique des transferts, échanges entre managers et notifications privées.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { all, get, openDb, run } from '../src/db.ts';
import { seedDemoPlayers, seedGameweeks } from '../src/seed.ts';

let setups = 0;
async function setup() {
  // Adresse IP distincte par ligue de test (limite d'inscriptions par IP).
  const remoteAddress = `10.0.4.${++setups}`;
  const db = openDb(':memory:');
  seedGameweeks(db);
  seedDemoPlayers(db);
  const app = buildApp({ db });
  async function call(method: string, url: string, token?: string, body?: unknown) {
    const res = await app.inject({ method: method as 'GET', url, remoteAddress, headers: token ? { authorization: `Bearer ${token}` } : {}, payload: body as object | undefined });
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
  }
  const tokens: string[] = [];
  for (const u of ['alice', 'bruno', 'chloe', 'intrus', 'dany']) {
    tokens.push((await call('POST', '/api/auth/register', undefined, { username: u, password: 'motdepasse', acceptTerms: true })).json.token);
  }
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Test', teamName: 'Les A' })).json;
  await call('POST', '/api/leagues/join', tokens[1], { code: league.invite_code, teamName: 'Les B' });
  await call('POST', '/api/leagues/join', tokens[2], { code: league.invite_code, teamName: 'Les C' });
  await call('POST', '/api/leagues/join', tokens[4], { code: league.invite_code, teamName: 'Les D' }); // 4 équipes (nombre pair)
  const members = all<{ id: number; team_name: string }>(db, 'SELECT id, team_name FROM league_members WHERE league_id = ? ORDER BY id', [league.id]);
  return { db, app, call, tokens, league, members };
}

/** Chaque équipe (A, B) recrute 15 joueurs (5 de chaque bloc de postes) au prix plancher. */
async function recruit(ctx: Awaited<ReturnType<typeof setup>>) {
  const { db, call, tokens, league } = ctx;
  const pool = all<{ id: number; position: string; price: number }>(db, 'SELECT id, position, price FROM real_players ORDER BY price, id');
  const need: Record<string, number> = { PIL: 3, TAL: 2, '2L': 2, '3L': 3, DM: 1, DO: 1, CEN: 1, AIL: 1, ARR: 1 };
  const byPos = new Map<string, { id: number; price: number }[]>();
  for (const p of pool) byPos.set(p.position, [...(byPos.get(p.position) ?? []), p]);
  const owned: number[][] = [[], []];
  for (const [i, t] of tokens.slice(0, 2).entries()) {
    for (const [pos, n] of Object.entries(need)) {
      for (let k = 0; k < n; k++) {
        const p = byPos.get(pos)!.shift()!;
        assert.equal((await call('POST', `/api/leagues/${league.id}/bids`, t, { playerId: p.id, amount: p.price })).status, 200);
        owned[i].push(p.id);
      }
    }
  }
  assert.equal((await call('POST', `/api/leagues/${league.id}/mercato/resolve`, tokens[0])).status, 200);
  return owned;
}

test('liste de souhaits, filtres, tris, forme, comparateur et budget', async () => {
  const ctx = await setup();
  const { db, call, tokens, league } = ctx;
  const L = `/api/leagues/${league.id}`;
  const [p1, p2, p3] = all<{ id: number }>(db, "SELECT id FROM real_players WHERE position = 'DM' ORDER BY price DESC, id LIMIT 3");

  // Forme : 4 matchs pour p1 (dont un sans jouer), 1 pour p2.
  for (const [gw, rating, minutes] of [[1, 5, 80], [2, 6, 80], [3, 0, 0], [4, 7, 80], [5, 8, 60]] as const) {
    run(db, 'INSERT INTO real_match_stats (player_id, gameweek, minutes, rating, tries) VALUES (?, ?, ?, ?, ?)', [p1.id, gw, minutes, rating, gw === 5 ? 1 : 0]);
  }
  run(db, 'INSERT INTO real_match_stats (player_id, gameweek, minutes, rating) VALUES (?, 1, 80, 9)', [p2.id]);

  // Souhaits
  assert.equal((await call('PUT', `${L}/wishlist/${p1.id}`, tokens[1])).status, 200);
  assert.equal((await call('PUT', `${L}/wishlist/${p1.id}`, tokens[1])).status, 200, 'idempotent');
  assert.equal((await call('PUT', `${L}/wishlist/${p3.id}`, tokens[1])).status, 200);
  assert.equal((await call('PUT', `${L}/wishlist/999999`, tokens[1])).status, 404);
  assert.equal((await call('PUT', `${L}/wishlist/${p1.id}`, tokens[3])).status, 403, 'pas membre');
  assert.equal((await call('DELETE', `${L}/wishlist/${p3.id}`, tokens[1])).status, 200);
  const wl = (await call('GET', `${L}/wishlist`, tokens[1])).json;
  assert.deepEqual(wl.map((p: { id: number }) => p.id), [p1.id]);
  assert.equal(wl[0].form, 7, 'forme = moyenne des 3 derniers matchs joués (6, 7, 8)');
  assert.equal((await call('GET', `${L}/wishlist`, tokens[0])).json.length, 0, 'souhaits propres à chaque manager');

  // Liste avancée
  const fav = (await call('GET', `${L}/mercato/players?favorites=true`, tokens[1])).json;
  assert.equal(fav.total, 1);
  assert.equal(fav.players[0].is_favorite, true);
  assert.deepEqual(fav.players[0].last_ratings.map((r: { rating: number }) => r.rating), [8, 7, 6]);
  assert.equal(fav.players[0].avg_rating, 6.5);
  assert.equal(fav.players[0].matches, 4);

  const byForm = (await call('GET', `${L}/mercato/players?position=DM&sort=form`, tokens[1])).json;
  assert.deepEqual(byForm.players.slice(0, 2).map((p: { id: number }) => p.id), [p2.id, p1.id], 'tri par forme décroissante');
  assert.equal(byForm.players[2].form, null, 'sans note en fin de liste');
  const byRatingAsc = (await call('GET', `${L}/mercato/players?position=DM&sort=rating&order=asc`, tokens[1])).json;
  assert.deepEqual(byRatingAsc.players.slice(0, 2).map((p: { id: number }) => p.id), [p1.id, p2.id]);
  const byName = (await call('GET', `${L}/mercato/players?sort=name&limit=200`, tokens[1])).json.players;
  const names = byName.map((p: { last_name: string }) => p.last_name);
  assert.deepEqual(names, [...names].sort((a: string, b: string) => a.localeCompare(b, 'fr')));
  const priced = (await call('GET', `${L}/mercato/players?minPrice=10&maxPrice=15&limit=200`, tokens[1])).json;
  assert.ok(priced.players.every((p: { price: number }) => p.price >= 10 && p.price <= 15));
  assert.equal(priced.total, get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_players WHERE active = 1 AND price BETWEEN 10 AND 15')!.n);
  assert.equal((await call('GET', `${L}/mercato/players?minPrice=20&maxPrice=10`, tokens[1])).status, 400);
  assert.equal((await call('GET', `${L}/mercato/players?sort=hack`, tokens[1])).status, 400);
  const club = get<{ club: string; first_name: string; last_name: string }>(db, 'SELECT club, first_name, last_name FROM real_players WHERE id = ?', [p1.id])!;
  const byClub = (await call('GET', `${L}/mercato/players?club=${encodeURIComponent(club.club)}&limit=200`, tokens[1])).json;
  assert.ok(byClub.players.length > 0 && byClub.players.every((p: { club: string }) => p.club === club.club));
  const searched = (await call('GET', `${L}/mercato/players?search=${encodeURIComponent(club.last_name)}`, tokens[1])).json;
  assert.ok(searched.players.some((p: { id: number }) => p.id === p1.id));
  const page2 = (await call('GET', `${L}/mercato/players?limit=10&offset=10`, tokens[1])).json;
  assert.equal(page2.players.length, 10);

  // Comparateur
  const cmp = (await call('GET', `${L}/compare?a=${p1.id}&b=${p2.id}`, tokens[1])).json;
  assert.equal(cmp.a.player.id, p1.id);
  assert.equal(cmp.a.extra.best_rating, 8);
  assert.equal(cmp.a.extra.tries_per_match, 0.25);
  assert.equal(cmp.b.summary.averageRating, 9);
  assert.equal((await call('GET', `${L}/compare?a=${p1.id}&b=${p1.id}`, tokens[1])).status, 400);
  assert.equal((await call('GET', `${L}/compare?a=${p1.id}&b=${p2.id}`, tokens[3])).status, 403);

  // Budget détaillé
  await call('POST', `${L}/bids`, tokens[1], { playerId: p1.id, amount: 40 });
  const budget = (await call('GET', `${L}/mercato/budget`, tokens[1])).json;
  assert.equal(budget.budget, 500);
  assert.equal(budget.committed, 40);
  assert.equal(budget.available, 460);
  assert.equal(budget.rosterValue, 0);
  assert.equal(budget.positions.find((p: { position: string }) => p.position === 'DM').pendingBids, 1);
  assert.equal(budget.positions.find((p: { position: string }) => p.position === 'PIL').missing, 3);
  const listed = (await call('GET', `${L}/mercato/players?favorites=true`, tokens[1])).json.players[0];
  assert.equal(listed.my_bid, 40);
  await ctx.app.close();
});

test('historique des transferts et alerte liste de souhaits', async () => {
  const ctx = await setup();
  const { db, call, tokens, league, members } = ctx;
  const L = `/api/leagues/${league.id}`;
  const owned = await recruit(ctx);
  const hist = (await call('GET', `${L}/transfers?kind=auction`, tokens[2])).json;
  assert.equal(hist.length, 30);
  assert.ok(hist[0].created_at && hist[0].to_team && hist[0].last_name && hist[0].amount > 0);
  assert.equal((await call('GET', `${L}/transfers`, tokens[3])).status, 403);

  // C met un joueur de B en favori ; B le libère → C est notifié, B non.
  const target = owned[1][0];
  await call('PUT', `${L}/wishlist/${target}`, tokens[2]);
  await call('PUT', `${L}/wishlist/${target}`, tokens[1]);
  assert.equal((await call('POST', `${L}/release`, tokens[1], { playerId: target })).status, 200);
  const rel = (await call('GET', `${L}/transfers?kind=release`, tokens[0])).json;
  assert.equal(rel.length, 1);
  assert.equal(rel[0].player_id, target);
  assert.equal(rel[0].from_member_id, members[1].id);
  const userC = get<{ id: number }>(db, "SELECT id FROM users WHERE username = 'chloe'")!.id;
  const userB = get<{ id: number }>(db, "SELECT id FROM users WHERE username = 'bruno'")!.id;
  const notifs = all<{ kind: string; link: string; read_at: string | null; league_id: number }>(db, 'SELECT * FROM user_notifications WHERE user_id = ?', [userC]);
  assert.equal(notifs.length, 1);
  assert.equal(notifs[0].kind, 'wishlist_free');
  assert.equal(notifs[0].league_id, league.id);
  assert.equal(notifs[0].read_at, null);
  assert.equal(all(db, "SELECT 1 FROM user_notifications WHERE user_id = ? AND kind = 'wishlist_free'", [userB]).length, 0);
  const mine = (await call('GET', `${L}/transfers?memberId=${members[1].id}&limit=5`, tokens[0])).json;
  assert.equal(mine.length, 5);
  assert.equal(mine[0].kind, 'release', 'plus récent en premier');
  await ctx.app.close();
});

test('échanges entre managers : cas valides et refusés', async () => {
  const ctx = await setup();
  const { db, call, tokens, league, members } = ctx;
  const L = `/api/leagues/${league.id}`;
  const [A, B, C] = members;
  const owned = await recruit(ctx);
  const budget = (mid: number) => get<{ b: number }>(db, 'SELECT budget_remaining AS b FROM league_members WHERE id = ?', [mid])!.b;
  const ownerOf = (pid: number) => get<{ member_id: number }>(db, 'SELECT member_id FROM league_rosters WHERE league_id = ? AND player_id = ?', [league.id, pid])?.member_id;
  const [a1, a2] = owned[0];
  const [b1, b2] = owned[1];

  // --- Refus à la proposition ---
  const bad = async (body: object, token: string = tokens[0]) => (await call('POST', `${L}/trades`, token, body)).status;
  assert.ok(tokens.every(Boolean));
  assert.equal(await bad({ toMemberId: A.id, offeredPlayerIds: [a1], requestedPlayerIds: [] }), 400, 'pas avec soi-même');
  assert.equal(await bad({ toMemberId: B.id, offeredPlayerIds: [], requestedPlayerIds: [] }), 400, 'au moins un joueur');
  assert.equal(await bad({ toMemberId: B.id, offeredPlayerIds: [b1], requestedPlayerIds: [] }), 400, 'je ne peux pas céder un joueur de B');
  assert.equal(await bad({ toMemberId: B.id, offeredPlayerIds: [a1], requestedPlayerIds: [a2] }), 400, 'demander mon propre joueur');
  assert.equal(await bad({ toMemberId: B.id, offeredPlayerIds: [a1, a1], requestedPlayerIds: [] }), 400, 'doublon');
  assert.equal(await bad({ toMemberId: B.id, offeredPlayerIds: [a1], requestedPlayerIds: [], cash: 100000 }), 400, 'budget insuffisant');
  assert.equal(await bad({ toMemberId: B.id, offeredPlayerIds: [a1], requestedPlayerIds: [], cash: -100000 }), 400, 'budget adverse insuffisant');
  assert.equal(await bad({ toMemberId: 999999, offeredPlayerIds: [a1], requestedPlayerIds: [] }), 404, 'équipe hors ligue');
  assert.equal(await bad({ toMemberId: B.id, offeredPlayerIds: [a1], requestedPlayerIds: [] }, tokens[3]), 403, 'intrus');

  // --- Proposition A → B : a1 + 10 contre b1 ---
  const offer = await call('POST', `${L}/trades`, tokens[0], { toMemberId: B.id, offeredPlayerIds: [a1], requestedPlayerIds: [b1], cash: 10, message: 'Allez, topons là !' });
  assert.equal(offer.status, 200);
  assert.equal(offer.json.status, 'pending');
  assert.equal(offer.json.problem, null);
  const tradeId = offer.json.id;
  const userB = get<{ id: number }>(db, "SELECT id FROM users WHERE username = 'bruno'")!.id;
  assert.equal(get<{ kind: string }>(db, 'SELECT kind FROM user_notifications WHERE user_id = ? ORDER BY id DESC', [userB])!.kind, 'trade_offer');

  const listB = (await call('GET', `${L}/trades`, tokens[1])).json;
  assert.equal(listB.received.length, 1);
  assert.equal(listB.sent.length, 0);
  assert.deepEqual(listB.received[0].offered.map((p: { player_id: number }) => p.player_id), [a1]);
  assert.deepEqual(listB.received[0].requested.map((p: { player_id: number }) => p.player_id), [b1]);
  assert.equal((await call('GET', `${L}/trades`, tokens[0])).json.sent.length, 1);
  assert.equal((await call('GET', `${L}/trades`, tokens[2])).json.received.length, 0, 'C ne voit pas l’échange');

  // Seul le destinataire accepte / refuse ; seul le proposeur annule.
  assert.equal((await call('POST', `${L}/trades/${tradeId}/accept`, tokens[0])).status, 403);
  assert.equal((await call('POST', `${L}/trades/${tradeId}/accept`, tokens[2])).status, 403);
  assert.equal((await call('POST', `${L}/trades/${tradeId}/cancel`, tokens[1])).status, 403);
  assert.equal((await call('POST', `${L}/trades/${tradeId}/hack`, tokens[1])).status, 400);

  // Saison lancée + compo de B enregistrée avec b1 pour la prochaine journée.
  assert.equal((await call('POST', `${L}/start`, tokens[0])).status, 200);
  const lineupB = (await call('GET', `${L}/lineup`, tokens[1])).json;
  const gw = lineupB.gameweek.number;
  const slotOfB1 = lineupB.roster.find((p: { id: number }) => p.id === b1).position === 'PIL' ? '1' : '16';
  assert.equal((await call('PUT', `${L}/lineup`, tokens[1], { gameweek: gw, slots: { [slotOfB1]: b1, '17': b2 }, card: null })).status, 200);

  // Journée en cours : acceptation interdite (même règle que la libération).
  const kickoff = get<{ first_kickoff: string }>(db, 'SELECT first_kickoff FROM gameweeks WHERE number = ?', [gw])!.first_kickoff;
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [new Date(Date.now() - 3600_000).toISOString(), gw]);
  const locked = await call('POST', `${L}/trades/${tradeId}/accept`, tokens[1]);
  assert.equal(locked.status, 400);
  assert.match(locked.json.error, /journée en cours/);
  assert.equal((await call('GET', `${L}/trades`, tokens[1])).json.locked, true);
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [kickoff, gw]);

  // Autre offre concurrente sur a1 (A → C) : deviendra caduque.
  const other = (await call('POST', `${L}/trades`, tokens[0], { toMemberId: C.id, offeredPlayerIds: [a1], requestedPlayerIds: [] })).json;

  // --- Acceptation ---
  const before = { a: budget(A.id), b: budget(B.id) };
  const paidA1 = get<{ price: number }>(db, 'SELECT price FROM league_rosters WHERE player_id = ? AND league_id = ?', [a1, league.id])!.price;
  const ok = await call('POST', `${L}/trades/${tradeId}/accept`, tokens[1]);
  assert.equal(ok.status, 200, ok.json?.error);
  assert.equal(ok.json.status, 'accepted');
  assert.equal(ownerOf(a1), B.id);
  assert.equal(ownerOf(b1), A.id);
  assert.equal(budget(A.id), before.a - 10);
  assert.equal(budget(B.id), before.b + 10);
  assert.equal(get<{ price: number }>(db, 'SELECT price FROM league_rosters WHERE player_id = ? AND league_id = ?', [a1, league.id])!.price, paidA1, 'le prix payé suit le joueur');
  // b1 retiré de la compo enregistrée de B ; b2 reste.
  const slots = JSON.parse(get<{ slots: string }>(db, 'SELECT slots FROM weekly_lineups WHERE member_id = ? AND gameweek = ?', [B.id, gw])!.slots);
  assert.equal(slots[slotOfB1], null);
  assert.equal(slots['17'], b2);
  // Comptoir, historique, notifications, offre concurrente caduque.
  const feed = all<{ body: string }>(db, "SELECT body FROM league_messages WHERE league_id = ? AND kind = 'system'", [league.id]);
  assert.ok(feed.some((m) => m.body.startsWith('🤝 Échange conclu') && m.body.includes('Les A') && m.body.includes('10 de budget')));
  const tr = (await call('GET', `${L}/transfers?kind=trade`, tokens[2])).json;
  assert.equal(tr.length, 3, '2 joueurs + 1 versement');
  assert.ok(tr.some((t: { player_id: number | null; amount: number }) => t.player_id === null && t.amount === 10));
  const userA = get<{ id: number }>(db, "SELECT id FROM users WHERE username = 'alice'")!.id;
  assert.ok(all(db, "SELECT 1 FROM user_notifications WHERE user_id = ? AND kind = 'trade_accepted'", [userA]).length === 1);
  assert.equal(get<{ status: string }>(db, 'SELECT status FROM trade_offers WHERE id = ?', [other.id])!.status, 'expired');
  assert.equal((await call('POST', `${L}/trades/${tradeId}/accept`, tokens[1])).status, 400, 'déjà acceptée');
  assert.equal((await call('POST', `${L}/trades/${other.id}/accept`, tokens[2])).status, 400, 'offre caduque');

  // --- Offre devenue invalide (joueur libéré entre-temps) ---
  const stale = (await call('POST', `${L}/trades`, tokens[1], { toMemberId: A.id, offeredPlayerIds: [b2], requestedPlayerIds: [a2], cash: -5 })).json;
  assert.equal((await call('POST', `${L}/release`, tokens[0], { playerId: a2 })).status, 200);
  assert.match((await call('GET', `${L}/trades`, tokens[0])).json.received[0].problem, /effectif prévu/);
  const staleRes = await call('POST', `${L}/trades/${stale.id}/accept`, tokens[0]);
  assert.equal(staleRes.status, 400);
  assert.equal(ownerOf(b2), B.id, 'rien n’a bougé');

  // --- Budget devenu insuffisant à l'acceptation ---
  const rich = (await call('POST', `${L}/trades`, tokens[1], { toMemberId: A.id, offeredPlayerIds: [b2], requestedPlayerIds: [], cash: -20 })).json;
  run(db, 'UPDATE league_members SET budget_remaining = 5 WHERE id = ?', [A.id]);
  const poor = await call('POST', `${L}/trades/${rich.id}/accept`, tokens[0]);
  assert.equal(poor.status, 400);
  assert.match(poor.json.error, /Budget insuffisant/);
  assert.equal(ownerOf(b2), B.id);
  assert.equal(budget(A.id), 5);

  // --- Refus et annulation ---
  assert.equal((await call('POST', `${L}/trades/${rich.id}/refuse`, tokens[0])).json.status, 'refused');
  assert.ok(all(db, "SELECT 1 FROM user_notifications WHERE user_id = ? AND kind = 'trade_refused'", [userB]).length === 1);
  const toCancel = (await call('POST', `${L}/trades`, tokens[1], { toMemberId: C.id, offeredPlayerIds: [b2], requestedPlayerIds: [] })).json;
  assert.equal((await call('POST', `${L}/trades/${toCancel.id}/cancel`, tokens[1])).json.status, 'cancelled');
  assert.equal((await call('POST', `${L}/trades/${toCancel.id}/refuse`, tokens[2])).status, 400);
  const histB = (await call('GET', `${L}/trades`, tokens[1])).json;
  assert.deepEqual(histB.sent.map((t: { id: number }) => t.id), [stale.id], 'l’offre devenue invalide reste visible (avec son problème)');
  assert.ok(histB.history.length >= 3);

  // Échange sans contrepartie (don d'un joueur) et effectif maximum.
  const gift = (await call('POST', `${L}/trades`, tokens[1], { toMemberId: C.id, offeredPlayerIds: [b2], requestedPlayerIds: [] })).json;
  assert.equal((await call('POST', `${L}/trades/${gift.id}/accept`, tokens[2])).status, 200);
  assert.equal(ownerOf(b2), C.id);
  await ctx.app.close();
});
