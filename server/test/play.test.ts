// Le direct du week-end, les pronos, les duels express et les jeux de comptoir, sur la vraie saison.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { all, type Db, get, openDb, run } from '../src/db.ts';
import { weekStart } from '../src/services/arcade.ts';
import { tickReminders } from '../src/services/clock.ts';
import { DAILY, newDuel, playDuel } from '../src/services/duels.ts';
import { closeGameweekAllLeagues } from '../src/services/gameweeks.ts';
import { editRealMatch } from '../src/services/realStats.ts';
import { closeReadyRounds } from '../src/top14/sync.ts';
import { bootTop14 } from '../src/top14/sync.ts';
import { seedGameweeks } from '../src/seed.ts';

let address = 0;
/** La vraie saison, avec les journées 13 et suivantes ramenées dans le futur quelle que soit la date du jour. */
async function setup() {
  const ip = `10.1.0.${++address}`;
  const db = openDb(':memory:');
  seedGameweeks(db);
  bootTop14(db);
  for (let n = 13; n <= 26; n++) {
    const at = new Date(Date.now() + (n - 12) * 7 * 86_400_000).toISOString();
    run(db, 'UPDATE gameweeks SET first_kickoff = ?, closed_at = NULL WHERE number = ?', [at, n]);
    run(db, "UPDATE real_matches SET kickoff = ?, status = 'scheduled', home_score = NULL, away_score = NULL, home_tries = NULL, away_tries = NULL, stats_source = NULL WHERE gameweek = ?", [at, n]);
    run(db, 'DELETE FROM real_match_stats WHERE gameweek = ?', [n]);
  }
  const app = buildApp({ db });
  async function call(method: string, url: string, token?: string, body?: unknown) {
    const res = await app.inject({ method: method as 'GET', url, headers: { 'cf-connecting-ip': ip, ...(token ? { authorization: `Bearer ${token}` } : {}) }, payload: body as object | undefined });
    return { status: res.statusCode, json: res.body ? JSON.parse(res.body) : null };
  }
  const tokens: string[] = [];
  const ids: number[] = [];
  for (const u of ['alice', 'bruno', 'carla']) {
    const r = (await call('POST', '/api/auth/register', undefined, { username: u, password: 'motdepasse', acceptTerms: true })).json;
    tokens.push(r.token);
    ids.push(r.user.id);
  }
  return { db, call, tokens, ids };
}

const matchesOf = (db: Db, n: number) => all<{ id: number; home: string; away: string }>(db, 'SELECT id, home, away FROM real_matches WHERE gameweek = ? ORDER BY id', [n]);
const kickOff = (db: Db, n: number, hoursAgo: number) => {
  const at = new Date(Date.now() - hoursAgo * 3600_000).toISOString();
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [at, n]);
  run(db, 'UPDATE real_matches SET kickoff = ? WHERE gameweek = ?', [at, n]);
};
const finish = (db: Db, id: number, home: number, away: number) => editRealMatch(db, id, { status: 'finished', home_score: home, away_score: away, home_tries: Math.floor(home / 8), away_tries: Math.floor(away / 8) });
const befriend = (db: Db, a: number, b: number) => run(db, 'INSERT INTO friendships (user_a, user_b) VALUES (?, ?)', [Math.min(a, b), Math.max(a, b)]);

test('direct : score provisoire match après match, puis résultat définitif', async () => {
  const { db, call, tokens } = await setup();
  const q = (await call('POST', '/api/leagues/quick', tokens[0], { teamName: 'Les Mordus', opponents: 1 })).json;
  assert.equal(q.startGameweek, 13);
  assert.deepEqual((await call('GET', '/api/live', tokens[0])).json.duels, [], 'rien avant le coup d’envoi');
  const fixture = get<{ id: number }>(db, 'SELECT id FROM league_fixtures WHERE league_id = ? AND gameweek = 13', [q.id])!.id;
  assert.equal((await call('GET', `/api/leagues/${q.id}/fixtures/${fixture}`, tokens[0])).json.live, null);

  kickOff(db, 13, 2);
  const matches = matchesOf(db, 13);
  const at0 = (await call('GET', '/api/live', tokens[0])).json.duels[0];
  assert.deepEqual([at0.fixtureId, at0.finished, at0.total], [fixture, 0, 7]);
  assert.equal(at0[at0.mine].team, 'Les Mordus');
  assert.equal(at0[at0.mine].waiting, 15, 'personne n’a encore joué');
  assert.deepEqual([at0.home.score, at0.away.score], [0, 0]);

  for (const m of matches.slice(0, 4)) finish(db, m.id, 34, 17);
  const mid = (await call('GET', '/api/live', tokens[0])).json.duels[0];
  assert.equal(mid.finished, 4);
  assert.ok(mid.home.waiting < 15 && mid.away.waiting < 15, 'des joueurs ont fini');
  const sheet = (await call('GET', `/api/leagues/${q.id}/fixtures/${fixture}`, tokens[0])).json;
  assert.equal(sheet.result, null, 'pas encore de résultat officiel');
  assert.equal(sheet.live.home.score, mid.home.score);
  const waiting = sheet.live.home.players.filter((p: { waiting?: boolean }) => p.waiting);
  for (const p of waiting) assert.deepEqual([p.rating, p.virtualTry, p.points], [null, false, 0], 'un joueur en attente ne rapporte rien');
  assert.deepEqual(closeReadyRounds(db), [], 'la journée n’est pas finie');

  for (const m of matches.slice(4)) finish(db, m.id, 20, 23);
  const end = (await call('GET', '/api/live', tokens[0])).json.duels[0];
  assert.deepEqual([end.finished, end.home.waiting, end.away.waiting], [7, 0, 0]);
  assert.deepEqual(closeReadyRounds(db, Date.now() + 48 * 3600_000), [13]);
  const done = (await call('GET', `/api/leagues/${q.id}/fixtures/${fixture}`, tokens[0])).json;
  assert.equal(done.status, 'played');
  assert.equal(done.live, null);
  assert.deepEqual([done.home.score, done.away.score], [end.home.score, end.away.score], 'le direct donnait le bon score');
  assert.deepEqual((await call('GET', '/api/live', tokens[0])).json.duels, []);
});

test('pronos : barème, secret jusqu’au coup d’envoi, classements', async () => {
  const { db, call, tokens, ids } = await setup();
  befriend(db, ids[0], ids[1]);
  const [m1, m2, m3] = matchesOf(db, 13);
  assert.equal((await call('GET', '/api/pronos')).status, 401);
  const put = (t: string, list: [number, number, number][]) => call('PUT', '/api/pronos', t, { pronos: list.map(([matchId, home, away]) => ({ matchId, home, away })) });
  assert.equal((await put(tokens[0], [[m1.id, 24, 17], [m2.id, 30, 10], [m3.id, 12, 15]])).json.saved, 3);
  assert.equal((await put(tokens[1], [[m1.id, 20, 18], [m2.id, 10, 13]])).json.saved, 2);
  assert.equal((await put(tokens[0], [[m1.id, 24, 18]])).json.saved, 1, 'modifiable');
  assert.equal((await put(tokens[0], [[m1.id, 24, -1]])).status, 400);
  assert.equal((await put(tokens[0], [[999_999, 24, 1]])).status, 404);

  type M = { id: number; open: boolean; prono: { home: number; away: number; points: number | null } | null; crowd: { total: number; home: number } | null; friends: { username: string; points: number }[] };
  const see = async (t: string, id: number) => ((await call('GET', '/api/pronos?round=13', t)).json.matches as M[]).find((m) => m.id === id)!;
  const mine = await see(tokens[0], m1.id);
  assert.deepEqual([mine.open, mine.prono, mine.crowd?.total, mine.crowd?.home, mine.friends], [true, { home: 24, away: 18, points: null }, 2, 100, []], 'les pronos des potes restent secrets');
  assert.equal((await see(tokens[2], m1.id)).crowd, null, 'pas de tendance avant d’avoir joué');

  kickOff(db, 13, 2);
  assert.equal((await put(tokens[2], [[m1.id, 1, 2]])).status, 400, 'trop tard');
  finish(db, m1.id, 24, 18);
  finish(db, m2.id, 25, 9);
  finish(db, m3.id, 22, 3);
  const after = await see(tokens[0], m1.id);
  assert.equal(after.prono?.points, 10, 'score exact : 3 + 2 + 5');
  assert.deepEqual(after.friends.map((f) => [f.username, f.points]), [['bruno', 5]], 'bon vainqueur, écart à 4 points');
  assert.equal((await see(tokens[0], m2.id)).prono?.points, 5);
  assert.equal((await see(tokens[0], m3.id)).prono?.points, 0);

  const rank = (await call('GET', '/api/pronos/classement', tokens[1])).json;
  assert.deepEqual(rank.rows.map((r: { username: string; points: number; exact: number; played: number }) => [r.username, r.points, r.exact, r.played]), [['alice', 15, 1, 3], ['bruno', 5, 0, 2]]);
  assert.equal(rank.me.rank, 2);
  assert.equal((await call('GET', '/api/pronos/classement?scope=amis', tokens[2])).json.total, 0);
  assert.equal((await call('GET', '/api/pronos/classement?scope=amis&round=13', tokens[0])).json.total, 2);
  const league = (await call('POST', '/api/leagues', tokens[0], { name: 'Test', teamName: 'Les A' })).json;
  assert.equal((await call('GET', `/api/pronos/classement?scope=${league.id}`, tokens[0])).json.total, 1);
  assert.equal((await call('GET', `/api/pronos/classement?scope=${league.id}`, tokens[1])).status, 403);
});

test('duel express : équipe tirée au sort, compo, résultat, classement', async () => {
  const { db, call, tokens } = await setup();
  const home = (await call('GET', '/api/duels', tokens[0])).json;
  assert.deepEqual([home.available, home.left, home.me.played, home.pending], [true, DAILY, 0, null]);
  assert.equal((await call('POST', '/api/duels', tokens[0], { level: 'impossible' })).status, 400);
  const d = (await call('POST', '/api/duels', tokens[0], { level: 'normal' })).json;
  assert.equal(d.squad.length, 23);
  assert.equal(d.gameweek, null, 'la journée reste secrète');
  assert.equal(d.result, null);
  assert.equal(Object.keys(d.suggestion).length, 23);
  assert.ok(!('slots' in d.opponent), 'la compo adverse reste cachée');
  assert.equal((await call('GET', `/api/duels/${d.id}`, tokens[1])).status, 404, 'pas le duel des autres');

  const play = (slots: unknown, card: string | null = null, id = d.id) => call('POST', `/api/duels/${id}/jouer`, tokens[0], { slots, card });
  const outsider = get<{ id: number }>(db, `SELECT id FROM real_players WHERE active = 1 AND id NOT IN (${d.squad.map((p: { id: number }) => p.id).join(',')}) LIMIT 1`)!.id;
  assert.equal((await play({ ...d.suggestion, 20: outsider })).status, 400);
  assert.equal((await play({ ...d.suggestion, 1: d.suggestion[9] })).status, 400, 'un demi de mêlée ne joue pas pilier');
  assert.equal((await play({ 1: d.suggestion[1] })).status, 400, 'feuille trop vide');
  assert.equal((await play(d.suggestion, 'troisieme_mi_temps')).status, 400);
  const r = await play(d.suggestion, 'chistera');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(['victoire', 'nul', 'défaite'].includes(r.json.outcome));
  assert.equal(r.json.points, r.json.outcome === 'victoire' ? 2 : r.json.outcome === 'nul' ? 1 : 0);
  assert.ok(r.json.gameweek >= 2 && r.json.gameweek <= 12);
  assert.equal(r.json.result.home.players.length >= 15, true);
  assert.equal(r.json.left, DAILY - 1);
  assert.equal((await play(d.suggestion)).status, 400, 'un duel ne se rejoue pas');

  // Un seul duel en préparation, et dix par jour comptent au classement.
  const a = (await call('POST', '/api/duels', tokens[0], { level: 'facile' })).json;
  const b = (await call('POST', '/api/duels', tokens[0], { level: 'costaud' })).json;
  assert.equal((await call('GET', `/api/duels/${a.id}`, tokens[0])).status, 404);
  assert.equal((await call('GET', '/api/duels', tokens[0])).json.pending, b.id);
  let last = { ranked: true, points: 0 };
  for (let i = 0; i < DAILY; i++) {
    const x = (await call('POST', '/api/duels', tokens[0], { level: 'facile' })).json;
    last = (await play(x.suggestion, null, x.id)).json;
  }
  assert.deepEqual([last.ranked, last.points], [false, 0], 'le onzième est pour le plaisir');
  const end = (await call('GET', '/api/duels', tokens[0])).json;
  assert.equal(end.me.played, DAILY + 1);
  assert.equal(end.me.wins + end.me.draws + end.me.losses, DAILY + 1);
  assert.equal(end.left, 0);
  assert.equal(end.recent.length, 10);
  assert.equal(end.ranking[0].username, 'alice');
});

test('duel express : le niveau change vraiment la difficulté', async () => {
  const { db, ids } = await setup();
  const margin = { facile: 0, costaud: 0 };
  for (const level of ['facile', 'costaud'] as const) {
    for (let i = 0; i < 120; i++) {
      const d = newDuel(db, ids[0], level);
      const r = playDuel(db, ids[0], d.id, d.suggestion!, null).result!;
      margin[level] += (r.home.score - r.away.score) / 120;
    }
  }
  // Écart moyen mesuré sur 400 duels : environ +6 en facile, -7 en costaud.
  assert.ok(margin.facile > margin.costaud + 3, JSON.stringify(margin));
});

test('jeux de comptoir : meilleur score, classement de la semaine, triche refusée', async () => {
  const { db, call, tokens, ids } = await setup();
  befriend(db, ids[0], ids[1]);
  const send = (t: string, game: string, score: number, seconds: number) => call('POST', `/api/jeux/${game}`, t, { score, seconds });
  assert.equal((await send(tokens[0], 'transfo', 50, 60)).json.record, true);
  const second = (await send(tokens[0], 'transfo', 30, 60)).json;
  assert.deepEqual([second.record, second.best, second.ranking.me.score], [false, 50, 50]);
  await send(tokens[1], 'transfo', 70, 80);
  await send(tokens[2], 'transfo', 60, 80);
  const all3 = (await call('GET', '/api/jeux/transfo', tokens[0])).json;
  assert.deepEqual(all3.rows.map((r: { username: string }) => r.username), ['bruno', 'carla', 'alice']);
  assert.deepEqual((await call('GET', '/api/jeux/transfo?amis=1', tokens[0])).json.rows.map((r: { username: string }) => r.username), ['bruno', 'alice']);
  assert.equal((await send(tokens[0], 'transfo', 5000, 60)).status, 400, 'au-delà du possible');
  assert.equal((await send(tokens[0], 'transfo', 300, 2)).status, 400, 'trop rapide');
  assert.equal((await send(tokens[0], 'casino', 1, 1)).status, 400);
  run(db, "UPDATE arcade_scores SET day = '2020-01-01' WHERE user_id = ?", [ids[1]]);
  assert.equal((await call('GET', '/api/jeux/transfo', tokens[0])).json.total, 2, 'la semaine repart de zéro');
  assert.equal((await call('GET', '/api/jeux/transfo?period=toujours', tokens[0])).json.rows[0].username, 'bruno');
  const home = (await call('GET', '/api/jeux', tokens[0])).json.games;
  assert.deepEqual([home.transfo.best, home.transfo.rank, home.transfo.leader.username, home.quiz.best], [50, 2, 'carla', null]);
  const nul = (await call('POST', '/api/jeux/saucisson', tokens[0], { score: 0, seconds: 20 })).json;
  assert.deepEqual([nul.best, nul.record, nul.ranking.me, nul.ranking.total], [0, false, null, 0], 'zéro point : pas de place au classement');
  assert.equal(weekStart(Date.parse('2026-12-27T23:00:00Z')), '2026-12-21');
  assert.equal(weekStart(Date.parse('2026-12-28T00:00:00Z')), '2026-12-28');
});

test('quiz : quatre réponses, une seule bonne, questions variées', async () => {
  const { db, call, tokens } = await setup();
  run(db, "UPDATE real_players SET photo_file = id || '.webp' WHERE id % 2 = 0");
  const { questions } = (await call('GET', '/api/jeux/quiz/questions', tokens[0])).json;
  assert.deepEqual((await call('GET', '/api/jeux/quiz?period=semaine&amis=0', tokens[0])).json.rows, [], 'le classement du quiz est à part');
  assert.equal(questions.length, 40);
  assert.equal(new Set(questions.map((q: { player: { id: number } }) => q.player.id)).size, 40, 'jamais deux fois le même joueur');
  for (const q of questions) {
    assert.ok(q.choices.length === 4 && new Set(q.choices).size === 4, JSON.stringify(q));
    assert.ok(q.answer >= 0 && q.answer < 4);
    if (q.kind === 'club') assert.equal(q.choices[q.answer], q.player.club);
    if (q.kind === 'nom') assert.ok(q.player.photo && q.choices[q.answer] === q.player.name);
  }
  assert.ok(new Set(questions.map((q: { kind: string }) => q.kind)).size >= 3);
});

test('rappels la veille, bilan des pronos, forme et vrai adversaire dans la compo', async () => {
  const { db, call, tokens, ids } = await setup();
  const q = (await call('POST', '/api/leagues/quick', tokens[0], { teamName: 'Les Mordus', opponents: 1 })).json;
  const day = 86_400_000;
  const soon = new Date(Date.now() + 20 * 3600_000).toISOString();

  const lineup = (await call('GET', `/api/leagues/${q.id}/lineup?gameweek=13`, tokens[0])).json;
  assert.equal(lineup.roster.length, 23);
  assert.ok(lineup.roster.every((p: { match: { opponent: string; home: boolean } | null; form: number | null; rounds: number }) => p.match && p.match.opponent && p.rounds === 5));
  assert.ok(lineup.roster.some((p: { form: number | null }) => p.form !== null && p.form >= 3 && p.form <= 10));

  // Alice joue un prono sur la J12 déjà passée : elle est « habituée », Bruno non.
  const old = matchesOf(db, 12)[0];
  run(db, 'INSERT INTO pronos (user_id, match_id, home_score, away_score) VALUES (?, ?, 20, 10)', [ids[0], old.id]);

  assert.equal(tickReminders(db, Date.now()), 0, 'trop tôt');
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = 13', [soon]);
  assert.equal(tickReminders(db), 2, 'une compo et un prono à faire');
  assert.equal(tickReminders(db), 0, 'un seul rappel par journée');
  const inbox = (await call('GET', '/api/me/notifications', tokens[0])).json.items as { kind: string; link: string }[];
  assert.deepEqual(new Set(inbox.map((i) => i.kind)), new Set(['lineup_reminder', 'prono_reminder']));
  assert.equal(inbox.find((i) => i.kind === 'lineup_reminder')!.link, `/league/${q.id}?tab=lineup&gw=13`);
  assert.equal((await call('GET', '/api/me/notifications', tokens[1])).json.items.length, 0);

  // Compo et pronos faits : plus aucun rappel la journée suivante pour qui est à jour.
  const j14 = matchesOf(db, 14);
  await call('PUT', '/api/pronos', tokens[0], { pronos: [{ matchId: j14[0].id, home: 25, away: 12 }] });
  const slots = (await call('GET', `/api/leagues/${q.id}/lineup/suggestion?gameweek=14`, tokens[0])).json.slots;
  assert.equal((await call('PUT', `/api/leagues/${q.id}/lineup`, tokens[0], { gameweek: 14, slots, card: null })).status, 200);
  run(db, 'UPDATE gameweeks SET first_kickoff = ?, closed_at = ? WHERE number = 13', [new Date(Date.now() - 5 * day).toISOString(), soon]);
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = 14', [soon]);
  assert.equal(tickReminders(db), 0);

  // La journée finie, le bilan arrive une seule fois, avec le rang.
  await call('PUT', '/api/pronos', tokens[1], { pronos: [{ matchId: j14[0].id, home: 10, away: 30 }] });
  kickOff(db, 14, 60);
  j14.forEach((m) => finish(db, m.id, 25, 12));
  closeReadyRounds(db);
  closeGameweekAllLeagues(db, 14);
  const results = (await call('GET', '/api/me/notifications', tokens[0])).json.items.filter((i: { kind: string }) => i.kind === 'prono_result') as { title: string; body: string; link: string }[];
  assert.equal(results.length, 1);
  assert.match(results[0].title, /J14 : 10 points/);
  assert.match(results[0].body, /1\/1 bon vainqueur, 1er sur 2/);
  assert.equal(results[0].link, '/pronos?round=14');
  assert.match((await call('GET', '/api/me/notifications', tokens[1])).json.items[0].title, /J14 : 0 point$/);
});

test('fiche d’un joueur hors ligue : historique avec les vrais adversaires, et sa situation dans mes ligues', async () => {
  const { db, call, tokens } = await setup();
  const q = (await call('POST', '/api/leagues/quick', tokens[0], { teamName: 'Les Mordus', opponents: 1 })).json;
  const mine = get<{ player_id: number }>(db, 'SELECT r.player_id FROM league_rosters r JOIN league_members m ON m.id = r.member_id WHERE m.league_id = ? AND m.team_name = ?', [q.id, 'Les Mordus'])!.player_id;
  const r = await call('GET', `/api/top14/players/${mine}`, tokens[0]);
  assert.equal(r.status, 200);
  const { player, history, next, leagues, summary } = r.json;
  const rows = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_match_stats WHERE player_id = ?', [mine])!.n;
  assert.ok(rows > 0 && rows <= 12);
  assert.equal(history.length, rows);
  assert.equal(new Set(history.map((h: { gameweek: number }) => h.gameweek)).size, rows, 'une seule ligne par journée');
  assert.ok(history.every((h: { match: { opponent: string; score: number[] } }) => h.match.opponent !== player.club && h.match.score.length === 2));
  assert.equal(next.gameweek, 13);
  assert.notEqual(next.opponent, player.club);
  assert.ok(summary.matches <= 12);
  assert.deepEqual(leagues.map((l: { id: number; owner: { mine: boolean } }) => [l.id, l.owner.mine]), [[q.id, true]]);
  assert.deepEqual((await call('GET', `/api/top14/players/${mine}`, tokens[1])).json.leagues, []);
  assert.equal((await call('GET', '/api/top14/players/999999', tokens[0])).status, 404);
  assert.equal((await call('GET', `/api/top14/players/${mine}`)).status, 401);
  // La fiche vue depuis la ligue garde le propriétaire et l'enchère.
  const inLeague = (await call('GET', `/api/leagues/${q.id}/players/${mine}`, tokens[0])).json;
  assert.equal(inLeague.owner.mine, true);
  assert.equal(inLeague.myBid, null);
  assert.equal(inLeague.history.length, rows);
});
