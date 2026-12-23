// v0.4 Stats, records & saisons : calculs sur une ligue simulée + cycle complet « nouvelle saison ».
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { all, get, openDb, run } from '../src/db.ts';
import { SLOT_POSITIONS } from '../src/rules/constants.ts';
import { seedDemoPlayers, seedGameweeks } from '../src/seed.ts';
import { bestXV } from '../src/services/stats.ts';

function setup() {
  const db = openDb(':memory:');
  seedGameweeks(db);
  seedDemoPlayers(db);
  const app = buildApp({ db });
  async function call(method: string, url: string, token?: string, body?: unknown) {
    const res = await app.inject({ method: method as 'GET', url, headers: token ? { authorization: `Bearer ${token}` } : {}, payload: body as object | undefined });
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
  }
  async function user(name: string) {
    return (await call('POST', '/api/auth/register', undefined, { username: name, password: 'motdepasse', acceptTerms: true })).json.token as string;
  }
  return { db, app, call, user };
}

type P = { id: number; pos: string; points: number; rating: number; real?: number; virtual?: boolean; played?: boolean };
function side(score: number, players: P[]) {
  const lines = players.map((p, i) => ({
    slot: i + 1, playerId: p.id, name: `Joueur ${p.id}`, position: p.pos, substitute: false, replacedPlayerId: null, replacedReason: null,
    played: p.played ?? true, baseRating: p.rating, rating: p.rating, cartonOrange: false, realTries: p.real ?? 0, virtualTry: !!p.virtual,
    kickPoints: 0, doubled: false, points: p.points,
  }));
  const realTries = lines.reduce((a, l) => a + l.realTries, 0);
  const virtualTries = lines.filter((l) => l.virtualTry).length;
  return { score, realTries, virtualTries, tries: realTries + virtualTries, defenseAverage: { AV: 5, TQ: 5 }, cardPlayed: null, cardCancelled: false, players: lines };
}

test('stats v0.4 : équipe type, évolution, records, classements, managers, partage', async () => {
  const { db, app, call, user } = setup();
  const tokens = [await user('alice'), await user('bruno'), await user('chloe'), await user('denis')];
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Ligue Stats', teamName: 'Les A' })).json;
  for (const [i, t] of tokens.slice(1).entries()) await call('POST', '/api/leagues/join', t, { code: league.invite_code, teamName: `Les ${'BCD'[i]}` });
  const m = Object.fromEntries(all<{ id: number; team_name: string }>(db, 'SELECT id, team_name FROM league_members WHERE league_id = ?', [league.id]).map((r) => [r.team_name.slice(-1), r.id]));
  const ids = (pos: string, n: number) => all<{ id: number }>(db, 'SELECT id FROM real_players WHERE position = ? ORDER BY id LIMIT ?', [pos, n]).map((r) => r.id);
  const [p1, p2, p3] = ids('PIL', 3);
  const [a1, a2] = ids('ARR', 2);
  const [d1] = ids('DO', 1);
  const [cen1, cen2, cen3] = ids('CEN', 3);

  // Calendrier simulé : 3 journées, 2 matchs par journée.
  const fx = (gw: number, home: string, away: string, hs: number, as: number, hp: number, ap: number, hPl: P[], aPl: P[]) => {
    const h = side(hs, hPl);
    const a = side(as, aPl);
    const details = { home: h, away: a, homeTablePoints: hp, awayTablePoints: ap, winner: hs > as ? 'home' : hs < as ? 'away' : 'draw', bonuses: { home: [], away: [] } };
    run(
      db,
      `INSERT INTO league_fixtures (league_id, round, gameweek, home_member_id, away_member_id, status, home_score, away_score, home_tries, away_tries, home_points, away_points, details)
       VALUES (?, ?, ?, ?, ?, 'played', ?, ?, ?, ?, ?, ?, ?)`,
      [league.id, gw, gw, m[home], m[away], hs, as, h.tries, a.tries, hp, ap, JSON.stringify(details)],
    );
  };
  fx(1, 'A', 'B', 30, 10, 4, 0, [{ id: p1, pos: 'PIL', points: 10, rating: 7, real: 2 }], [{ id: cen2, pos: 'CEN', points: 5, rating: 6, virtual: true }]);
  fx(1, 'C', 'D', 20, 20, 2, 2, [], []);
  fx(2, 'A', 'C', 25, 5, 4, 0, [{ id: p1, pos: 'PIL', points: 25, rating: 8, real: 5 }], [{ id: cen1, pos: 'CEN', points: 7, rating: 7.5 }]);
  fx(2, 'B', 'D', 15, 12, 4, 1, [{ id: cen2, pos: 'CEN', points: 4, rating: 5 }], []);
  fx(3, 'A', 'D', 40, 0, 4, 0,
    [
      { id: p1, pos: 'PIL', points: 10, rating: 9, real: 2 },
      { id: p2, pos: 'PIL', points: 5, rating: 7, real: 1 },
      { id: a1, pos: 'ARR', points: 8, rating: 8, virtual: true },
      { id: d1, pos: 'DO', points: 12, rating: 7 },
    ],
    [
      { id: p3, pos: 'PIL', points: 3, rating: 6 },
      { id: a2, pos: 'ARR', points: 6, rating: 6.5 },
      { id: cen3, pos: 'CEN', points: 50, rating: 0, played: false },
    ]);
  fx(3, 'C', 'B', 18, 17, 4, 1, [{ id: cen1, pos: 'CEN', points: 18, rating: 8 }], []);
  run(db, "UPDATE leagues SET status = 'season', start_gameweek = 1 WHERE id = ?", [league.id]);
  const base = `/api/leagues/${league.id}`;

  // Sécurité : réservé aux membres
  const outsider = await user('zorro');
  for (const path of ['stats/team-of-week', 'stats/ranking-history', 'stats/records', 'stats/leaders', 'stats/managers', 'standings/share', 'seasons']) {
    assert.equal((await call('GET', `${base}/${path}`, outsider)).status, 403, path);
    assert.equal((await call('GET', `${base}/${path}`)).status, 401, path);
  }
  assert.equal((await call('GET', `${base}/stats/team-of-week?gameweek=abc`, tokens[0])).status, 400);

  // 39. Équipe type (dernière journée par défaut)
  const tow = (await call('GET', `${base}/stats/team-of-week`, tokens[1])).json;
  assert.deepEqual(tow.gameweeks, [1, 2, 3]);
  assert.equal(tow.gameweek, 3);
  const bySlot = Object.fromEntries(tow.players.map((p: { slot: number; playerId: number }) => [p.slot, p.playerId]));
  assert.deepEqual(bySlot, { 1: p1, 2: p3, 3: p2, 10: d1, 11: a2, 12: cen1, 15: a1 }, 'poste principal d’abord, puis postes secondaires');
  assert.equal(tow.total, 62, 'le joueur qui n’a pas joué est exclu');
  assert.ok(tow.players.every((p: { club: string | null }) => p.club));
  assert.equal(tow.players.find((p: { slot: number }) => p.slot === 12).team, 'Les C');
  const tow1 = (await call('GET', `${base}/stats/team-of-week?gameweek=1`, tokens[1])).json;
  assert.equal(tow1.gameweek, 1);
  assert.equal(tow1.total, 15);
  assert.equal((await call('GET', `${base}/stats/team-of-week?gameweek=9`, tokens[1])).json.players.length, 0);

  // 40. Évolution du classement
  const hist = (await call('GET', `${base}/stats/ranking-history`, tokens[2])).json;
  assert.deepEqual(hist.gameweeks, [1, 2, 3]);
  assert.equal(hist.myMemberId, m.C);
  const ranks = Object.fromEntries(hist.teams.map((t: { team_name: string; ranks: number[] }) => [t.team_name, t.ranks]));
  assert.deepEqual(ranks, { 'Les A': [1, 1, 1], 'Les B': [4, 2, 3], 'Les C': [2, 4, 2], 'Les D': [3, 3, 4] });
  assert.deepEqual(hist.teams.find((t: { team_name: string }) => t.team_name === 'Les B').points, [0, 4, 5]);
  const detail = (await call('GET', base, tokens[0])).json;
  assert.deepEqual(
    detail.standings.map((s: { team_name: string }) => s.team_name),
    ['Les A', 'Les C', 'Les B', 'Les D'],
    'le dernier point de la courbe correspond au classement officiel',
  );

  // 41. Records
  const rec = (await call('GET', `${base}/stats/records`, tokens[0])).json;
  assert.deepEqual([rec.bestScore.team, rec.bestScore.score, rec.bestScore.gameweek], ['Les A', 40, 3]);
  assert.deepEqual([rec.biggestWin.winner, rec.biggestWin.loser, rec.biggestWin.margin, rec.biggestWin.score], ['Les A', 'Les D', 40, '40–0']);
  assert.deepEqual([rec.bestPlayerMatch.playerId, rec.bestPlayerMatch.points, rec.bestPlayerMatch.gameweek], [p1, 25, 2], 'un joueur non entré en jeu ne compte pas');
  assert.deepEqual([rec.longestWinStreak.team, rec.longestWinStreak.count, rec.longestWinStreak.fromGameweek, rec.longestWinStreak.toGameweek], ['Les A', 3, 1, 3]);
  assert.deepEqual([rec.mostTries.team, rec.mostTries.tries, rec.mostTries.realTries, rec.mostTries.virtualTries, rec.mostTries.gameweek], ['Les A', 5, 5, 0, 2]);

  // 42. Classements individuels
  const lead = (await call('GET', `${base}/stats/leaders`, tokens[3])).json;
  assert.deepEqual([lead.scorers[0].playerId, lead.scorers[0].points, lead.scorers[0].appearances], [p1, 45, 3]);
  assert.deepEqual([lead.realTries[0].playerId, lead.realTries[0].realTries], [p1, 9]);
  assert.deepEqual(lead.virtualTries.map((p: { playerId: number }) => p.playerId), [cen2, a1], 'égalité départagée aux points');
  assert.deepEqual(lead.ratings.map((p: { playerId: number; averageRating: number }) => [p.playerId, p.averageRating]), [[p1, 8]], 'minimum 3 matchs');
  assert.equal(lead.minMatchesForRating, 3);
  assert.deepEqual([lead.mvps[0].playerId, lead.mvps[0].mvps], [p1, 2]);
  assert.equal(lead.mvps.reduce((a: number, p: { mvps: number }) => a + p.mvps, 0), 5, 'un homme du match par match avec des joueurs');

  // 44. Managers
  const mgr = (await call('GET', `${base}/stats/managers`, tokens[0])).json;
  const byTeam = Object.fromEntries(mgr.managers.map((x: { team_name: string }) => [x.team_name, x]));
  assert.deepEqual(byTeam['Les A'].form, ['V', 'V', 'V']);
  assert.deepEqual(byTeam['Les A'].streak, { outcome: 'V', count: 3 });
  assert.equal(byTeam['Les A'].averageFor, 31.67);
  assert.equal(byTeam['Les A'].averageAgainst, 5);
  assert.deepEqual([byTeam['Les A'].best.gameweek, byTeam['Les A'].best.opponent], [3, 'Les D']);
  assert.equal(byTeam['Les A'].worst.gameweek, 2);
  assert.deepEqual(byTeam['Les B'].form, ['D', 'V', 'D']);
  assert.deepEqual(byTeam['Les B'].streak, { outcome: 'D', count: 1 });
  assert.deepEqual([byTeam['Les B'].best.gameweek, byTeam['Les B'].worst.gameweek], [2, 1]);
  assert.deepEqual(byTeam['Les C'].form, ['N', 'D', 'V']);
  assert.deepEqual(byTeam['Les D'].streak, { outcome: 'D', count: 2 });
  assert.deepEqual([byTeam['Les D'].won, byTeam['Les D'].drawn, byTeam['Les D'].lost], [0, 1, 2]);

  // 45. Partage
  const share = (await call('GET', `${base}/standings/share`, tokens[0])).json.text as string;
  assert.ok(share.startsWith('🏉 Ligue Stats — classement après la J3'), share);
  assert.ok(share.includes('🥇 Les A — 12 pts (3V 0N 0D, +80)'), share);
  assert.ok(share.includes('🥈 Les C') && share.includes('🥉 Les B') && share.includes('4. Les D'), share);

  // Pas encore de nouvelle saison possible (saison en cours)
  assert.equal((await call('POST', `${base}/new-season`, tokens[0])).status, 400);
  await app.close();
});

test('équipe type : attribution gloutonne par poste', () => {
  const mk = (playerId: number, position: 'PIL' | 'TAL' | 'DM', points: number) =>
    ({ playerId, name: `J${playerId}`, position, club: null, team: 'X', memberId: 1, points, rating: 5, realTries: 0, virtualTry: false });
  const xv = bestXV([mk(1, 'PIL', 3), mk(2, 'TAL', 1), mk(3, 'PIL', 9), mk(4, 'PIL', 4), mk(5, 'DM', 2), mk(6, 'DM', 8), mk(1, 'PIL', 3)]);
  assert.deepEqual(xv.map((p) => [p.slot, p.playerId]), [[1, 3], [2, 2], [3, 4], [9, 6]], 'le talonneur garde le n°2, le pilier en trop et le 2e DM restent dehors');
});

test('nouvelle saison : archive, remise à zéro, palmarès', async () => {
  const { db, app, call, user } = setup();
  const admin = { 'x-admin-key': 'dev-admin' };
  const tokens = [await user('paul'), await user('jacques')];
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Les Copains', teamName: 'Les Saucissons' })).json;
  await call('POST', '/api/leagues/join', tokens[1], { code: league.invite_code, teamName: 'Les Jambons' });
  const base = `/api/leagues/${league.id}`;

  async function recruit() {
    const pool = all<{ id: number; position: string; price: number }>(
      db, 'SELECT id, position, price FROM real_players WHERE id NOT IN (SELECT player_id FROM league_rosters WHERE league_id = ?) ORDER BY price, id', [league.id],
    );
    const need: Record<string, number> = { PIL: 3, TAL: 2, '2L': 3, '3L': 4, DM: 2, DO: 2, CEN: 3, AIL: 2, ARR: 2 };
    const byPos = new Map<string, { id: number; price: number }[]>();
    for (const p of pool) byPos.set(p.position, [...(byPos.get(p.position) ?? []), p]);
    for (const t of tokens) {
      for (const [pos, n] of Object.entries(need)) {
        for (let k = 0; k < n; k++) {
          const p = byPos.get(pos)!.shift()!;
          assert.equal((await call('POST', `${base}/bids`, t, { playerId: p.id, amount: p.price })).status, 200);
        }
      }
    }
    assert.equal((await call('POST', `${base}/mercato/resolve`, tokens[0])).status, 200);
  }
  async function playSeason() {
    const started = await call('POST', `${base}/start`, tokens[0], { short: true });
    assert.equal(started.status, 200, JSON.stringify(started.json));
    for (let r = 0; r < started.json.rounds; r++) {
      let gw = 0;
      for (const t of tokens) {
        const lineup = (await call('GET', `${base}/lineup`, t)).json;
        const roster = [...lineup.roster];
        const slots: Record<string, number> = {};
        for (let s = 1; s <= 15; s++) {
          const idx = roster.findIndex((p: { position: string }) => SLOT_POSITIONS[s].includes(p.position as never));
          if (idx >= 0) slots[s] = roster.splice(idx, 1)[0].id;
        }
        gw = lineup.gameweek.number;
        assert.equal((await call('PUT', `${base}/lineup`, t, { gameweek: gw, slots, card: null })).status, 200);
      }
      run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [new Date(Date.now() - 3600_000).toISOString(), gw]);
      await app.inject({ method: 'POST', url: '/api/admin/stats/simulate', headers: admin, payload: { gameweek: gw } });
      const closed = await call('POST', `${base}/close-gameweek`, tokens[0], { gameweek: gw });
      assert.equal(closed.status, 200, JSON.stringify(closed.json));
    }
  }

  await recruit();
  await playSeason();
  const finished = (await call('GET', base, tokens[0])).json;
  assert.equal(finished.league.status, 'finished');
  const champion = finished.standings[0];

  // Cohérence des stats calculées sur une vraie saison simulée
  const hist = (await call('GET', `${base}/stats/ranking-history`, tokens[1])).json;
  assert.equal(hist.gameweeks.length, 2);
  for (const t of hist.teams) {
    const rank = finished.standings.findIndex((s: { member_id: number }) => s.member_id === t.member_id) + 1;
    assert.equal(t.ranks.at(-1), rank, 'courbe = classement officiel');
  }
  const tow = (await call('GET', `${base}/stats/team-of-week`, tokens[1])).json;
  assert.ok(tow.players.length > 0 && tow.players.length <= 15);
  for (const p of tow.players) assert.ok(SLOT_POSITIONS[p.slot].includes(p.position), `poste valide pour le n°${p.slot}`);
  const mgr = (await call('GET', `${base}/stats/managers`, tokens[0])).json;
  assert.ok(mgr.managers.every((x: { played: number; form: string[] }) => x.played === 2 && x.form.length === 2));
  const share = (await call('GET', `${base}/standings/share`, tokens[1])).json.text as string;
  assert.ok(share.includes('classement final') && share.includes(`🥇 ${champion.team_name}`), share);

  // État avant la nouvelle saison
  const usersBefore = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM users')!.n;
  const messagesBefore = all<{ id: number; body: string }>(db, 'SELECT id, body FROM league_messages WHERE league_id = ? ORDER BY id', [league.id]);
  const oldResults = messagesBefore.filter((x) => x.body.startsWith('🏉 Résultats'));
  assert.equal(oldResults.length, 2);

  // Seul le président peut lancer la nouvelle saison
  assert.equal((await call('POST', `${base}/new-season`, tokens[1])).status, 403);
  const outsider = await user('intrus');
  assert.equal((await call('POST', `${base}/new-season`, outsider)).status, 403);
  const ns = await call('POST', `${base}/new-season`, tokens[0]);
  assert.equal(ns.status, 200, JSON.stringify(ns.json));
  assert.deepEqual([ns.json.archivedSeason, ns.json.season, ns.json.champion], [1, 2, champion.team_name]);
  assert.equal((await call('POST', `${base}/new-season`, tokens[0])).status, 400, 'pas deux fois de suite');

  // Remise à zéro
  const after = (await call('GET', base, tokens[0])).json;
  assert.equal(after.league.status, 'mercato');
  assert.equal(after.league.start_gameweek, null);
  assert.equal(after.members.length, 2);
  assert.ok(after.members.every((x: { roster_size: number }) => x.roster_size === 0));
  assert.ok(after.standings.every((s: { played: number; table_points: number }) => s.played === 0 && s.table_points === 0));
  assert.equal(after.me.budget_remaining, league.budget);
  for (const table of ['league_fixtures', 'weekly_lineups', 'mercato_bids', 'league_rosters']) {
    assert.equal(get<{ n: number }>(db, `SELECT COUNT(*) AS n FROM ${table} WHERE league_id = ?`, [league.id])!.n, 0, table);
  }
  // Comptes et messages intacts (un message d'annonce en plus)
  assert.equal(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM users')!.n, usersBefore + 1, 'seul l’intrus du test a été créé');
  const messagesAfter = all<{ id: number; body: string }>(db, 'SELECT id, body FROM league_messages WHERE league_id = ? ORDER BY id', [league.id]);
  assert.deepEqual(messagesAfter.slice(0, messagesBefore.length), messagesBefore);
  assert.equal(messagesAfter.length, messagesBefore.length + 1);
  assert.ok(messagesAfter.at(-1)!.body.includes('Nouvelle saison'));

  // Palmarès
  const pal = (await call('GET', `${base}/seasons`, tokens[1])).json;
  assert.equal(pal.currentSeason, 2);
  assert.equal(pal.canStartNewSeason, false);
  assert.equal(pal.seasons.length, 1);
  assert.equal(pal.seasons[0].champion.team, champion.team_name);
  assert.equal(pal.seasons[0].standings.length, 2);
  assert.equal(pal.seasons[0].standings[0].rank, 1);
  assert.ok(pal.seasons[0].leaders.scorers.length <= 3);
  assert.ok(pal.seasons[0].records.bestScore);
  assert.deepEqual(pal.hallOfFame.map((h: { titles: number }) => h.titles), [1]);

  // Saison 2 : les nouveaux résultats n'écrasent pas ceux de la saison 1
  await recruit();
  await playSeason();
  const msgs2 = all<{ body: string }>(db, 'SELECT body FROM league_messages WHERE league_id = ?', [league.id]);
  assert.equal(msgs2.filter((x) => x.body.startsWith('🏉 Résultats')).length, 4);
  for (const old of oldResults) assert.ok(msgs2.some((x) => x.body === old.body), 'ancien résultat conservé');
  const ns2 = await call('POST', `${base}/new-season`, tokens[0]);
  assert.equal(ns2.status, 200, JSON.stringify(ns2.json));
  const pal2 = (await call('GET', `${base}/seasons`, tokens[0])).json;
  assert.deepEqual(pal2.seasons.map((s: { season: number }) => s.season), [2, 1]);
  assert.equal(pal2.hallOfFame.reduce((a: number, h: { titles: number }) => a + h.titles, 0), 2);
  await app.close();
});

test('nouvelle saison : tout ou rien en cas d’erreur', async () => {
  const { db, app, call, user } = setup();
  const t = await user('solo');
  const league = (await call('POST', '/api/leagues', t, { name: 'Solo', teamName: 'Seul' })).json;
  run(db, "UPDATE leagues SET status = 'finished' WHERE id = ?", [league.id]);
  const rosterPlayer = all<{ id: number }>(db, 'SELECT id FROM real_players LIMIT 1')[0].id;
  const member = get<{ id: number }>(db, 'SELECT id FROM league_members WHERE league_id = ?', [league.id])!.id;
  run(db, 'INSERT INTO league_rosters (league_id, member_id, player_id, price) VALUES (?, ?, ?, 5)', [league.id, member, rosterPlayer]);
  // Archive incohérente (1 saison archivée mais numérotée 2) : la prochaine archive (n°2) entre en conflit → erreur → rien ne doit changer.
  run(db, 'INSERT INTO season_archive (league_id, season) VALUES (?, 2)', [league.id]);
  const res = await call('POST', `/api/leagues/${league.id}/new-season`, t);
  assert.equal(res.status, 500);
  assert.equal(get<{ status: string }>(db, 'SELECT status FROM leagues WHERE id = ?', [league.id])!.status, 'finished');
  assert.equal(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_rosters WHERE league_id = ?', [league.id])!.n, 1, 'transaction annulée');
  await app.close();
});
