// v0.4 Social : réactions, réponses, sondages, mentions, écussons, profils et succès.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { all, get, openDb, run } from '../src/db.ts';
import { SLOT_POSITIONS } from '../src/rules/constants.ts';
import { seedDemoPlayers, seedGameweeks } from '../src/seed.ts';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('comptoir social, profils managers et succès', async () => {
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
  for (const u of ['alice', 'bruno', 'zorro']) {
    tokens.push((await call('POST', '/api/auth/register', undefined, { username: u, password: 'motdepasse', acceptTerms: true })).json.token);
  }
  const [ta, tb, outsider] = tokens;
  const league = (await call('POST', '/api/leagues', ta, { name: 'Social', teamName: 'Les Ours' })).json;
  const L = `/api/leagues/${league.id}`;
  await call('POST', '/api/leagues/join', tb, { code: league.invite_code, teamName: 'Stade Bruno' });
  const members = all<{ id: number; team_name: string; user_id: number }>(db, 'SELECT id, team_name, user_id FROM league_members WHERE league_id = ? ORDER BY id', [league.id]);
  const [ma, mb] = members;

  // ---------- Réactions ----------
  const m1 = (await call('POST', `${L}/messages`, ta, { body: 'Salut le comptoir !' })).json;
  assert.deepEqual(m1.reactions, []);
  let r = await call('POST', `${L}/messages/${m1.id}/reactions`, tb, { emoji: '🍺' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.reactions, [{ emoji: '🍺', count: 1, mine: true }]);
  await call('POST', `${L}/messages/${m1.id}/reactions`, ta, { emoji: '🍺' });
  r = await call('POST', `${L}/messages/${m1.id}/reactions`, ta, { emoji: '🔥' });
  assert.deepEqual(r.json.reactions, [{ emoji: '🔥', count: 1, mine: true }, { emoji: '🍺', count: 2, mine: true }]);
  r = await call('POST', `${L}/messages/${m1.id}/reactions`, ta, { emoji: '🍺' });
  assert.deepEqual(r.json.reactions.find((x: { emoji: string }) => x.emoji === '🍺'), { emoji: '🍺', count: 1, mine: false }, 'bascule : retirée');
  assert.equal((await call('POST', `${L}/messages/${m1.id}/reactions`, ta, { emoji: '🐍' })).status, 400, 'emoji hors liste');
  assert.equal((await call('POST', `${L}/messages/${m1.id}/reactions`, outsider, { emoji: '👍' })).status, 403, 'réservé aux membres');

  // ---------- Réponse + mention ----------
  const reply = await call('POST', `${L}/messages`, tb, { body: 'Salut @les ours, prêts à prendre la fessée ?', replyTo: m1.id });
  assert.equal(reply.status, 200);
  assert.equal(reply.json.reply_to.id, m1.id);
  assert.equal(reply.json.reply_to.team_name, 'Les Ours');
  assert.equal(reply.json.reply_to.body, 'Salut le comptoir !');
  const notif = get<{ kind: string; title: string; link: string }>(db, "SELECT kind, title, link FROM user_notifications WHERE user_id = ? AND kind = 'mention'", [ma.user_id]);
  assert.ok(notif, 'la personne mentionnée est notifiée');
  assert.match(notif.title, /Stade Bruno/);
  assert.equal(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM user_notifications WHERE user_id = ? AND kind = 'mention'", [mb.user_id])!.n, 0);
  await pause(1600);
  assert.equal((await call('POST', `${L}/messages`, tb, { body: 'Hop', replyTo: 999999 })).status, 400, 'réponse à un message inexistant');

  // ---------- Sondage ----------
  await pause(1600);
  assert.equal((await call('POST', `${L}/polls`, ta, { question: 'Où la 3e mi-temps ?', options: ['Bar'] })).status, 400, 'au moins 2 choix');
  assert.equal((await call('POST', `${L}/polls`, ta, { question: 'Où ?', options: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] })).status, 400, '6 choix max');
  const poll = await call('POST', `${L}/polls`, ta, { question: 'Où la 3e mi-temps ?', options: ['Au Bar des Sports', 'Chez Bruno', 'Au club-house'] });
  assert.equal(poll.status, 200);
  const pollId = poll.json.poll.id;
  assert.equal(poll.json.poll.options.length, 3);
  assert.equal(poll.json.poll.isAuthor, true);
  let v = await call('POST', `${L}/polls/${pollId}/vote`, tb, { option: 1 });
  assert.equal(v.json.poll.options[1].votes, 1);
  assert.equal(v.json.poll.myVote, 1);
  v = await call('POST', `${L}/polls/${pollId}/vote`, tb, { option: 2 });
  assert.deepEqual(v.json.poll.options.map((o: { votes: number }) => o.votes), [0, 0, 1], 'vote modifiable, un seul par manager');
  await call('POST', `${L}/polls/${pollId}/vote`, ta, { option: 2 });
  assert.equal((await call('POST', `${L}/polls/${pollId}/vote`, ta, { option: 7 })).status, 400);
  assert.equal((await call('POST', `${L}/polls/${pollId}/close`, tb)).status, 403, 'seul l’auteur clôt');
  const closed = await call('POST', `${L}/polls/${pollId}/close`, ta);
  assert.equal(closed.json.poll.closed, true);
  assert.equal(closed.json.poll.total, 2);
  assert.equal((await call('POST', `${L}/polls/${pollId}/vote`, tb, { option: 0 })).status, 400, 'sondage clos');
  const list = (await call('GET', `${L}/messages`, tb)).json;
  const pollMsg = list.find((m: { poll: unknown }) => m.poll);
  assert.equal(pollMsg.poll.myVote, 2);
  assert.equal(pollMsg.poll.isAuthor, false);

  // ---------- Écusson + devise ----------
  assert.equal((await call('PUT', `${L}/identity`, ta, { badgeEmoji: '🐻', color1: 'rouge', color2: '#000000' })).status, 400);
  assert.equal((await call('PUT', `${L}/identity`, ta, { badgeEmoji: '🐻', color1: '#dc2626', color2: '#000000', motto: 'x'.repeat(81) })).status, 400);
  const ident = await call('PUT', `${L}/identity`, ta, { badgeEmoji: '🐻', color1: '#DC2626', color2: '#000000', motto: 'Toujours debout, jamais à genoux' });
  assert.equal(ident.status, 200);
  assert.equal(ident.json.badge_color1, '#dc2626');
  const ids = (await call('GET', `${L}/identities`, tb)).json;
  assert.equal(ids.find((x: { member_id: number }) => x.member_id === ma.id).badge_emoji, '🐻');
  const withBadge = (await call('GET', `${L}/messages`, tb)).json.find((m: { id: number }) => m.id === m1.id);
  assert.equal(withBadge.badge_emoji, '🐻', 'écusson affiché au Comptoir');

  // ---------- Bavard (50 messages) ----------
  for (let i = 0; i < 49; i++) run(db, "INSERT INTO league_messages (league_id, member_id, kind, body) VALUES (?, ?, 'chat', 'bla')", [league.id, mb.id]);
  await pause(1600);
  await call('POST', `${L}/messages`, tb, { body: 'Et de 50 !' });
  assert.ok(get(db, "SELECT 1 FROM member_badges WHERE member_id = ? AND badge = 'bavard'", [mb.id]), 'badge Bavard');

  // ---------- Saison : mercato, compos, journée ----------
  const pool = all<{ id: number; position: string; price: number }>(db, 'SELECT id, position, price FROM real_players ORDER BY price');
  const need: Record<string, number> = { PIL: 3, TAL: 2, '2L': 3, '3L': 4, DM: 2, DO: 2, CEN: 3, AIL: 2, ARR: 2 };
  const byPos = new Map<string, { id: number; price: number }[]>();
  for (const p of pool) byPos.set(p.position, [...(byPos.get(p.position) ?? []), p]);
  for (const t of [ta, tb]) {
    for (const [pos, n] of Object.entries(need)) {
      for (let k = 0; k < n; k++) {
        const p = byPos.get(pos)!.shift()!;
        await call('POST', `${L}/bids`, t, { playerId: p.id, amount: p.price });
      }
    }
  }
  assert.equal((await call('POST', `${L}/mercato/resolve`, ta)).status, 200);
  assert.equal((await call('POST', `${L}/start`, ta)).status, 200);
  let gw = 0;
  for (const t of [ta, tb]) {
    const lineup = (await call('GET', `${L}/lineup`, t)).json;
    const roster = [...lineup.roster];
    const slots: Record<string, number> = {};
    for (const s of [9, 1, 3, 2, 4, 5, 6, 7, 8, 11, 14, 15, 12, 13, 10]) {
      const idx = roster.findIndex((p: { position: string }) => SLOT_POSITIONS[s].includes(p.position as never));
      if (idx >= 0) slots[s] = roster.splice(idx, 1)[0].id;
    }
    gw = lineup.gameweek.number;
    assert.equal((await call('PUT', `${L}/lineup`, t, { gameweek: gw, slots, card: null })).status, 200);
  }
  run(db, 'UPDATE gameweeks SET first_kickoff = ? WHERE number = ?', [new Date(Date.now() - 50 * 3600_000).toISOString(), gw]);
  await call('POST', '/api/admin/stats/simulate', undefined, { gameweek: gw }, admin);
  assert.equal((await call('POST', `${L}/close-gameweek`, ta, { gameweek: gw })).status, 200);

  const badges = all<{ member_id: number; badge: string; gameweek: number | null }>(db, 'SELECT member_id, badge, gameweek FROM member_badges WHERE league_id = ?', [league.id]);
  const has = (m: number, b: string) => badges.some((x) => x.member_id === m && x.badge === b);
  assert.ok(has(ma.id, 'mercato_royal') && has(mb.id, 'mercato_royal'), '23 enchères gagnées → Mercato royal');
  assert.equal(badges.filter((x) => x.badge === 'leader').length, 1, 'un seul leader après la 1re journée');
  const fx = get<{ home_member_id: number; away_member_id: number; home_score: number; away_score: number }>(
    db,
    "SELECT home_member_id, away_member_id, home_score, away_score FROM league_fixtures WHERE league_id = ? AND status = 'played'",
    [league.id],
  )!;
  if (fx.home_score !== fx.away_score) {
    const winner = fx.home_score > fx.away_score ? fx.home_member_id : fx.away_member_id;
    assert.ok(has(winner, 'premiere_victoire'), 'Première victoire');
    assert.equal(badges.find((x) => x.member_id === winner && x.badge === 'premiere_victoire')!.gameweek, gw);
    assert.ok(has(winner, 'leader'));
  }
  const sys = (await call('GET', `${L}/messages`, ta)).json.filter((m: { kind: string }) => m.kind === 'system').map((m: { body: string }) => m.body);
  assert.ok(sys.some((b: string) => b.includes('débloque le succès') && b.includes('Mercato royal')), 'succès annoncé au Comptoir');
  const before = badges.length;
  await call('POST', `${L}/close-gameweek`, ta, { gameweek: gw });
  assert.equal(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM member_badges WHERE league_id = ?', [league.id])!.n, before, 'pas de doublon au recalcul');
  const sys2 = (await call('GET', `${L}/messages`, ta)).json.filter((m: { body: string }) => m.body.includes('Mercato royal'));
  assert.equal(sys2.length, 2, 'une annonce par manager, pas de doublon');
  assert.ok(get(db, "SELECT 1 FROM user_notifications WHERE user_id = ? AND kind = 'badge'", [ma.user_id]), 'notification de succès');

  // ---------- Profil manager ----------
  const prof = await call('GET', `${L}/members/${ma.id}/profile`, tb);
  assert.equal(prof.status, 200);
  assert.equal(prof.json.member.team_name, 'Les Ours');
  assert.equal(prof.json.member.motto, 'Toujours debout, jamais à genoux');
  assert.equal(prof.json.member.badge_emoji, '🐻');
  assert.equal(prof.json.member.is_me, false);
  assert.equal(prof.json.record.played, 1);
  assert.equal(prof.json.recentResults.length, 1);
  assert.equal(prof.json.recentResults[0].opponent, 'Stade Bruno');
  assert.equal(prof.json.streak.count, 1);
  assert.ok(prof.json.badges.length >= 12, 'au moins 12 succès possibles');
  assert.ok(prof.json.badges.find((b: { code: string }) => b.code === 'mercato_royal').earned_at);
  assert.ok(prof.json.bestPlayer === null || prof.json.bestPlayer.points >= 0);
  assert.equal((await call('GET', `${L}/members/${ma.id}/profile`, outsider)).status, 403);
  assert.equal((await call('GET', `${L}/members/999999/profile`, ta)).status, 404);
});
