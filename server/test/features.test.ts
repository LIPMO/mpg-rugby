// Fonctionnalités v0.2 : Comptoir, fiches joueurs, stats de ligue, accueil, outils admin.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { all, openDb, run } from '../src/db.ts';
import { SLOT_POSITIONS } from '../src/rules/constants.ts';
import { gameweeksReadyToClose } from '../src/services/admin.ts';
import { seedDemoPlayers, seedGameweeks } from '../src/seed.ts';

test('comptoir, fiches joueurs, stats, accueil et admin', async () => {
  const db = openDb(':memory:');
  seedGameweeks(db);
  seedDemoPlayers(db);
  const app = buildApp({ db });
  const admin = { 'x-admin-key': 'dev-admin' };
  async function call(method: string, url: string, token?: string, body?: unknown, headers: Record<string, string> = {}) {
    const res = await app.inject({ method: method as 'GET', url, headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) }, payload: body as object | undefined });
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
  }

  const tokens: string[] = [];
  for (const u of ['alice', 'bruno']) {
    tokens.push((await call('POST', '/api/auth/register', undefined, { username: u, password: 'motdepasse', acceptTerms: true })).json.token);
  }
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Test', teamName: 'Les A' })).json;
  await call('POST', '/api/leagues/join', tokens[1], { code: league.invite_code, teamName: 'Les B' });

  // Mercato : chaque équipe recrute un XV complet
  const pool = all<{ id: number; position: string; price: number }>(db, 'SELECT id, position, price FROM real_players ORDER BY price');
  const need: Record<string, number> = { PIL: 3, TAL: 2, '2L': 3, '3L': 4, DM: 2, DO: 2, CEN: 3, AIL: 2, ARR: 2 };
  const byPos = new Map<string, { id: number; price: number }[]>();
  for (const p of pool) byPos.set(p.position, [...(byPos.get(p.position) ?? []), p]);
  for (const t of tokens) {
    for (const [pos, n] of Object.entries(need)) {
      for (let k = 0; k < n; k++) {
        const p = byPos.get(pos)!.shift()!;
        await call('POST', `/api/leagues/${league.id}/bids`, t, { playerId: p.id, amount: p.price });
      }
    }
  }
  const star = byPos.get('DM')![0];
  await call('POST', `/api/leagues/${league.id}/bids`, tokens[0], { playerId: star.id, amount: star.price + 3 });
  const fiche = (await call('GET', `/api/leagues/${league.id}/players/${star.id}`, tokens[0])).json;
  assert.equal(fiche.myBid.amount, star.price + 3, 'la fiche montre mon enchère');
  assert.equal(fiche.owner, null);

  // Accueil : enchères en cours
  const home0 = (await call('GET', '/api/leagues', tokens[0])).json;
  assert.ok(home0[0].pending_bids > 0);
  assert.equal(home0[0].next_match, null);

  assert.equal((await call('POST', `/api/leagues/${league.id}/mercato/resolve`, tokens[0])).status, 200);
  assert.equal((await call('GET', `/api/leagues/${league.id}/players/${star.id}`, tokens[1])).json.owner.team_name, 'Les A');
  assert.equal((await call('POST', `/api/leagues/${league.id}/start`, tokens[0])).status, 200);

  // Accueil : prochain match + compo non validée
  const home1 = (await call('GET', '/api/leagues', tokens[1])).json[0];
  assert.equal(home1.next_match.opponent, 'Les A');
  assert.equal(home1.next_match.lineup_saved, false);

  // Compos puis calcul de la journée
  let gw = 0;
  for (const t of tokens) {
    const lineup = (await call('GET', `/api/leagues/${league.id}/lineup`, t)).json;
    const roster = [...lineup.roster];
    const slots: Record<string, number> = {};
    for (const s of [9, 1, 3, 2, 4, 5, 6, 7, 8, 11, 14, 15, 12, 13, 10]) {
      const idx = roster.findIndex((p: { position: string }) => SLOT_POSITIONS[s].includes(p.position as never));
      if (idx >= 0) slots[s] = roster.splice(idx, 1)[0].id;
    }
    gw = lineup.gameweek.number;
    assert.equal((await call('PUT', `/api/leagues/${league.id}/lineup`, t, { gameweek: gw, slots, card: null })).status, 200);
  }
  assert.equal((await call('GET', '/api/leagues', tokens[1])).json[0].next_match.lineup_saved, true);
  // Un joueur libéré après l'enregistrement de la compo n'y figure plus (il ne peut plus marquer pour son ancien manager).
  {
    const before = (await call('GET', `/api/leagues/${league.id}/lineup`, tokens[1])).json;
    const [slot, playerId] = Object.entries(before.slots as Record<string, number | null>).find(([, v]) => v)!;
    assert.equal((await call('POST', `/api/leagues/${league.id}/release`, tokens[1], { playerId })).status, 200);
    const after = (await call('GET', `/api/leagues/${league.id}/lineup`, tokens[1])).json;
    assert.equal(after.slots[slot], null, 'place laissée vide');
    // On le rachète pour la suite du test
    const price = all<{ price: number }>(db, 'SELECT price FROM real_players WHERE id = ?', [playerId])[0].price;
    assert.equal((await call('POST', `/api/leagues/${league.id}/bids`, tokens[1], { playerId, amount: price })).status, 200);
    await call('POST', `/api/leagues/${league.id}/mercato/resolve`, tokens[0]);
  }
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [new Date(Date.now() - 50 * 3600_000).toISOString(), gw]);
  await call('POST', '/api/admin/stats/simulate', undefined, { gameweek: gw }, admin);
  assert.deepEqual(gameweeksReadyToClose(db, 48), [gw], 'prête pour le calcul automatique');
  assert.equal((await call('POST', '/api/admin/gameweeks/close', undefined, { gameweek: gw }, admin)).status, 200);
  assert.deepEqual(gameweeksReadyToClose(db, 48), []);
  // Recalcul idempotent : pas de doublon dans le fil d'actu
  await call('POST', `/api/leagues/${league.id}/close-gameweek`, tokens[0], { gameweek: gw });

  // Comptoir : fil automatique + chat
  const msgs = (await call('GET', `/api/leagues/${league.id}/messages`, tokens[1])).json;
  const sys = msgs.filter((m: { kind: string }) => m.kind === 'system').map((m: { body: string }) => m.body);
  assert.ok(sys.some((b: string) => b.includes('débarque')), 'arrivée annoncée');
  assert.ok(sys.some((b: string) => b.includes('Tour 1 du mercato')), 'mercato annoncé');
  assert.ok(sys.some((b: string) => b.includes("Coup d'envoi de la saison")), 'saison annoncée');
  assert.equal(sys.filter((b: string) => b.includes(`Résultats de la J${gw}`)).length, 1, 'résultats publiés une seule fois');
  assert.ok(sys.some((b: string) => b.includes('Homme de la journée')));
  const posted = await call('POST', `/api/leagues/${league.id}/messages`, tokens[1], { body: '  On va vous manger 🍖  ' });
  assert.equal(posted.status, 200);
  assert.equal((await call('POST', `/api/leagues/${league.id}/messages`, tokens[1], { body: '   ' })).status, 400);
  const after = (await call('GET', `/api/leagues/${league.id}/messages?after=${msgs.at(-1).id}`, tokens[0])).json;
  assert.equal(after.length, 1);
  assert.equal(after[0].body, 'On va vous manger 🍖');
  assert.equal(after[0].team_name, 'Les B');
  assert.equal(after[0].mine, false);
  const outsider = (await call('POST', '/api/auth/register', undefined, { username: 'zorro', password: 'motdepasse', acceptTerms: true })).json.token;
  assert.equal((await call('GET', `/api/leagues/${league.id}/messages`, outsider)).status, 403, 'chat réservé aux membres');

  // Statistiques de ligue
  const stats = (await call('GET', `/api/leagues/${league.id}/stats`, tokens[0])).json;
  assert.equal(stats.gameweeksPlayed, 1);
  assert.ok(stats.topScorers.length > 0);
  assert.equal(stats.mvps.length, 1);
  assert.ok(stats.records.bestScore.score >= 0);
  const withStats = all<{ player_id: number }>(db, 'SELECT player_id FROM real_match_stats WHERE minutes > 0 LIMIT 1')[0].player_id;
  const played = (await call('GET', `/api/leagues/${league.id}/players/${withStats}`, tokens[0])).json;
  assert.equal(played.history.length, 1, 'historique de notes');
  assert.equal(played.summary.matches, 1);
  assert.ok(played.summary.averageRating > 0);

  // Noms d'utilisateur : uniques (casse ignorée), sans espace
  assert.equal((await call('POST', '/api/auth/register', undefined, { username: 'BRUNO', password: 'motdepasse', acceptTerms: true })).status, 400);
  assert.equal((await call('POST', '/api/auth/register', undefined, { username: 'avec espace', password: 'motdepasse', acceptTerms: true })).status, 400);

  // Admin : comptes, mot de passe provisoire, suppression de ligue
  const users = (await call('GET', '/api/admin/users', undefined, undefined, admin)).json;
  assert.equal(users.length, 3);
  const bruno = users.find((u: { username: string }) => u.username === 'bruno');
  const reset = (await call('POST', `/api/admin/users/${bruno.id}/reset-password`, undefined, undefined, admin)).json;
  assert.equal((await call('GET', '/api/me', tokens[1])).status, 401, 'anciennes sessions coupées');
  const relog = await call('POST', '/api/auth/login', undefined, { username: 'bruno', password: reset.temporaryPassword });
  assert.equal(relog.status, 200);
  assert.equal(relog.json.user.mustChangePassword, true, 'l’appli demande de changer le mot de passe provisoire');
  const fixed = await call('POST', '/api/me/password', relog.json.token, { currentPassword: reset.temporaryPassword, newPassword: 'bruno-perso' });
  assert.equal(fixed.json.user.mustChangePassword, false);
  assert.equal((await call('DELETE', `/api/admin/leagues/${league.id}`, undefined, undefined, admin)).status, 200);
  assert.equal((await call('GET', '/api/leagues', tokens[0])).json.length, 0);
  assert.equal((await call('GET', '/api/admin/users', undefined, undefined, {})).status, 401);
  await app.close();
});
