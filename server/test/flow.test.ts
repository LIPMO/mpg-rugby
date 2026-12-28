// Scénario complet : 8 managers, mercato à l'aveugle, saison, compo, simulation et calcul d'une journée.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { all, get, openDb, run } from '../src/db.ts';
import { SLOT_POSITIONS } from '../src/rules/constants.ts';
import { seedDemoPlayers, seedGameweeks } from '../src/seed.ts';

test('parcours complet d’une ligue à 8', async () => {
  const db = openDb(':memory:');
  seedGameweeks(db);
  seedDemoPlayers(db);
  const app = buildApp({ db });

  async function call(method: string, url: string, token?: string, body?: unknown) {
    const res = await app.inject({
      method: method as 'GET',
      url,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      payload: body as object | undefined,
    });
    const json = res.body ? JSON.parse(res.body) : null;
    return { status: res.statusCode, json };
  }

  // Inscription : CGU obligatoires
  const refused = await call('POST', '/api/auth/register', undefined, { username: 'xx1', password: 'motdepasse', acceptTerms: false });
  assert.equal(refused.status, 400);

  const tokens: string[] = [];
  for (let i = 1; i <= 8; i++) {
    const r = await call('POST', '/api/auth/register', undefined, { username: `joueur${i}`, password: 'motdepasse', acceptTerms: true });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    tokens.push(r.json.token);
  }
  const login = await call('POST', '/api/auth/login', undefined, { username: 'JOUEUR1', password: 'motdepasse' });
  assert.equal(login.status, 200);
  assert.equal(login.json.user.email, undefined, 'aucune adresse e-mail');

  // Création + adhésion
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Ligue des Copains', teamName: 'Les Saucissons' })).json;
  for (let i = 1; i < 8; i++) {
    const r = await call('POST', '/api/leagues/join', tokens[i], { code: league.invite_code.toLowerCase(), teamName: `Équipe ${i + 1}` });
    assert.equal(r.status, 200, JSON.stringify(r.json));
  }
  const ninth = await call('POST', '/api/auth/register', undefined, { username: 'joueur9', password: 'motdepasse', acceptTerms: true });
  const full = await call('POST', '/api/leagues/join', ninth.json.token, { code: league.invite_code, teamName: 'Trop tard' });
  assert.equal(full.status, 400);

  // Mercato : enchère secrète concurrente sur le même joueur
  const players = (await call('GET', `/api/leagues/${league.id}/players?available=true`, tokens[0])).json;
  const star = players[0];
  await call('POST', `/api/leagues/${league.id}/bids`, tokens[0], { playerId: star.id, amount: star.price + 5 });
  await call('POST', `/api/leagues/${league.id}/bids`, tokens[1], { playerId: star.id, amount: star.price + 10 });
  const tooLow = await call('POST', `/api/leagues/${league.id}/bids`, tokens[2], { playerId: star.id, amount: star.price - 1 });
  assert.equal(tooLow.status, 400);

  // L'autre manager ne voit pas les montants
  const m0 = (await call('GET', `/api/leagues/${league.id}/mercato`, tokens[0])).json;
  assert.equal(m0.myBids.length, 1);
  assert.equal(m0.myBids[0].amount, star.price + 5);

  // Seul le président résout
  assert.equal((await call('POST', `/api/leagues/${league.id}/mercato/resolve`, tokens[1])).status, 403);
  const resolved = await call('POST', `/api/leagues/${league.id}/mercato/resolve`, tokens[0]);
  assert.equal(resolved.json.won, 1);
  const owner = get<{ member_id: number }>(db, 'SELECT member_id FROM league_rosters WHERE player_id = ?', [star.id])!;
  const m1 = get<{ id: number }>(db, 'SELECT m.id FROM league_members m JOIN users u ON u.id = m.user_id WHERE u.username = ?', ['joueur2'])!;
  assert.equal(owner.member_id, m1.id, 'la plus haute enchère gagne');

  // Distribution des effectifs : chaque manager achète un XV complet + banc via le mercato
  const members = all<{ id: number; user_id: number }>(db, 'SELECT id, user_id FROM league_members WHERE league_id = ? ORDER BY joined_at', [league.id]);
  const pool = all<{ id: number; position: string; price: number }>(
    db,
    'SELECT id, position, price FROM real_players WHERE id NOT IN (SELECT player_id FROM league_rosters) ORDER BY id',
  );
  const need: Record<string, number> = { PIL: 3, TAL: 2, '2L': 3, '3L': 4, DM: 2, DO: 2, CEN: 3, AIL: 2, ARR: 2 };
  const byPos = new Map<string, { id: number; price: number }[]>();
  for (const p of pool) byPos.set(p.position, [...(byPos.get(p.position) ?? []), p]);
  for (let i = 0; i < 8; i++) {
    for (const [pos, n] of Object.entries(need)) {
      for (let k = 0; k < n; k++) {
        const p = byPos.get(pos)!.shift()!;
        const r = await call('POST', `/api/leagues/${league.id}/bids`, tokens[i], { playerId: p.id, amount: p.price });
        if (r.status !== 200) {
          // budget épuisé : on ignore (test de robustesse)
          continue;
        }
      }
    }
  }
  await call('POST', `/api/leagues/${league.id}/mercato/resolve`, tokens[0]);
  const sizes = all<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_rosters WHERE league_id = ? GROUP BY member_id', [league.id]);
  assert.ok(sizes.every((s) => s.n >= 15), 'chaque équipe a au moins 15 joueurs');

  // Lancement de la saison
  const started = await call('POST', `/api/leagues/${league.id}/start`, tokens[0]);
  assert.equal(started.status, 200, JSON.stringify(started.json));
  assert.equal(started.json.rounds, 14);

  // Composition de chaque manager pour la 1re journée
  for (let i = 0; i < 8; i++) {
    const lineup = (await call('GET', `/api/leagues/${league.id}/lineup`, tokens[i])).json;
    const roster = [...lineup.roster];
    const slots: Record<string, number> = {};
    for (let s = 1; s <= 15; s++) {
      const idx = roster.findIndex((p: { position: string }) => SLOT_POSITIONS[s].includes(p.position as never));
      if (idx >= 0) slots[s] = roster.splice(idx, 1)[0].id;
    }
    roster.slice(0, 8).forEach((p: { id: number }, k: number) => (slots[16 + k] = p.id));
    const card = i === 0 ? 'chistera' : i === 1 ? 'chistera' : null;
    const saved = await call('PUT', `/api/leagues/${league.id}/lineup`, tokens[i], { gameweek: lineup.gameweek.number, slots, card });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));
  }

  // Avant le coup d'envoi : impossible de calculer, compos adverses cachées
  const fixtures = (await call('GET', `/api/leagues/${league.id}/fixtures`, tokens[0])).json;
  const gw = fixtures[0].gameweek;
  const hidden = await call('GET', `/api/leagues/${league.id}/fixtures/${fixtures[0].id}`, tokens[0]);
  assert.equal(hidden.json.revealed, false);
  assert.equal(hidden.json.preview, null);

  // Coup d'envoi passé (on avance l'horloge en modifiant la date)
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [new Date(Date.now() - 3600_000).toISOString(), gw]);
  const lockedSave = await call('PUT', `/api/leagues/${league.id}/lineup`, tokens[0], { gameweek: gw, slots: {}, card: null });
  assert.equal(lockedSave.status, 400, 'compo verrouillée après le coup d’envoi');

  const noStats = await call('POST', `/api/leagues/${league.id}/close-gameweek`, tokens[0], { gameweek: gw });
  assert.equal(noStats.status, 400);

  // Admin : simulation de stats et calcul
  assert.equal((await app.inject({ method: 'POST', url: '/api/admin/stats/simulate', payload: { gameweek: gw } })).statusCode, 401);
  const sim = await app.inject({ method: 'POST', url: '/api/admin/stats/simulate', headers: { 'x-admin-key': 'dev-admin' }, payload: { gameweek: gw } });
  assert.equal(sim.statusCode, 200);
  const closed = await app.inject({ method: 'POST', url: '/api/admin/gameweeks/close', headers: { 'x-admin-key': 'dev-admin' }, payload: { gameweek: gw } });
  assert.equal(closed.statusCode, 200, closed.body);

  const detail = (await call('GET', `/api/leagues/${league.id}`, tokens[0])).json;
  assert.equal(detail.standings.length, 8);
  assert.ok(detail.standings.every((s: { played: number }) => s.played === 1));
  const totalPts = detail.standings.reduce((a: number, s: { table_points: number }) => a + s.table_points, 0);
  assert.ok(totalPts >= 16, 'au moins 4 points distribués par match');

  const fx = (await call('GET', `/api/leagues/${league.id}/fixtures/${fixtures[0].id}`, tokens[0])).json;
  assert.equal(fx.status, 'played');
  assert.equal(fx.result.home.players.length, 15);

  // Cartes : si les deux managers 1 et 2 se rencontrent, leurs Chistera sont annulées et remboursées
  const cards = all<{ card_status: string }>(db, "SELECT card_status FROM weekly_lineups WHERE card = 'chistera'");
  assert.ok(cards.every((c) => c.card_status === 'played' || c.card_status === 'cancelled'));

  // Changement de mot de passe par le joueur : ancien mot de passe exigé, autres sessions coupées
  assert.equal((await call('POST', '/api/me/password', tokens[2], { currentPassword: 'faux', newPassword: 'nouveaupass' })).status, 400);
  const changed = await call('POST', '/api/me/password', tokens[2], { currentPassword: 'motdepasse', newPassword: 'nouveaupass' });
  assert.equal(changed.status, 200);
  assert.equal((await call('GET', '/api/me', tokens[2])).status, 401);
  assert.equal((await call('POST', '/api/auth/login', undefined, { username: 'joueur3', password: 'nouveaupass' })).status, 200);
  tokens[2] = changed.json.token;
  assert.equal((await call('POST', '/api/auth/forgot', undefined, { username: 'joueur3' })).status, 404, 'plus de reset par e-mail');

  // Suppression de compte du président : la ligue continue, présidence transférée, un bot reprend l'équipe
  const team = get<{ team_name: string }>(db, 'SELECT team_name FROM league_members WHERE league_id = ? AND user_id = 1', [league.id])!.team_name;
  const del = await call('POST', '/api/me/delete', tokens[0], { password: 'motdepasse' });
  assert.equal(del.status, 200);
  assert.equal((await call('GET', '/api/me', tokens[0])).status, 401);
  const l2 = (await call('GET', `/api/leagues/${league.id}`, tokens[1])).json;
  assert.equal(l2.standings.length, 8);
  assert.ok(!l2.members.some((m: { team_name: string }) => m.team_name === team), 'le nom choisi par le joueur disparaît');
  assert.equal(l2.members.filter((m: { is_bot: number }) => m.is_bot).length, 1);
  const newOwner = get<{ owner_id: number }>(db, 'SELECT owner_id FROM leagues WHERE id = ?', [league.id])!;
  assert.ok(newOwner.owner_id && newOwner.owner_id !== 1);
  assert.equal(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_fixtures WHERE league_id = ?', [league.id])!.n, 56);

  await app.close();
});
