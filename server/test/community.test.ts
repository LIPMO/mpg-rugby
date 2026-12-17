// Communauté (salon général, amis, messages privés, blocages), modération et console d'administration 1.0.
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const dir = mkdtempSync(join(tmpdir(), 'bremus-commu-'));
process.env.DATABASE_PATH = join(dir, 'bremus.db');

async function setup() {
  const { buildApp } = await import('../src/app.ts');
  const { openDb } = await import('../src/db.ts');
  const { config } = await import('../src/config.ts');
  const db = openDb(':memory:');
  const app = buildApp({ db });
  const admin = { 'x-admin-key': config.adminKey };
  const call = async (method: string, url: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const r = await app.inject({
      method: method as 'GET',
      url,
      headers: { ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}), ...(opts.headers ?? {}) },
      ...(opts.body !== undefined ? { payload: opts.body as object } : {}),
    });
    let json: any = null;
    try {
      json = r.json();
    } catch {
      json = null;
    }
    return { status: r.statusCode, json };
  };
  const signup = async (username: string) => {
    const r = await call('POST', '/api/auth/register', { body: { username, password: 'motdepasse123', acceptTerms: true } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    return { token: r.json.token as string, id: r.json.user.id as number };
  };
  return { app, db, admin, call, signup };
}

test('salon général : messages, réponses, réactions, édition, filtre, mode lent, fermeture', async () => {
  const { call, signup, admin } = await setup();
  const a = await signup('Alice');
  const b = await signup('Bruno');

  assert.equal((await call('GET', '/api/chat/general/messages')).status, 401);
  const m1 = await call('POST', '/api/chat/general/messages', { token: a.token, body: { text: '  Salut le bar !  ' } });
  assert.equal(m1.status, 200);
  assert.equal(m1.json.text, 'Salut le bar !');
  assert.equal(m1.json.user.username, 'Alice');

  const m2 = await call('POST', '/api/chat/general/messages', { token: b.token, body: { text: 'Santé', replyTo: m1.json.id } });
  assert.equal(m2.json.replyTo.username, 'Alice');

  const list = await call('GET', '/api/chat/general/messages', { token: b.token });
  assert.equal(list.json.messages.length, 2);
  assert.equal(list.json.closed, false);

  const react = await call('POST', `/api/chat/messages/${m1.json.id}/reactions`, { token: b.token, body: { emoji: '🍺' } });
  assert.deepEqual(react.json.reactions, [{ emoji: '🍺', count: 1, mine: true }]);
  assert.equal((await call('POST', `/api/chat/messages/${m1.json.id}/reactions`, { token: b.token, body: { emoji: 'abc' } })).status, 400);

  assert.equal((await call('PATCH', `/api/chat/messages/${m1.json.id}`, { token: b.token, body: { text: 'piraté' } })).status, 403);
  const edited = await call('PATCH', `/api/chat/messages/${m1.json.id}`, { token: a.token, body: { text: 'Salut tout le bar !' } });
  assert.equal(edited.json.text, 'Salut tout le bar !');
  assert.ok(edited.json.editedAt);

  assert.equal((await call('DELETE', `/api/chat/messages/${m1.json.id}`, { token: b.token })).status, 403);

  // Filtre de mots (réglé par l'admin) : masqué par défaut.
  assert.equal((await call('PUT', '/api/admin/chat/settings', { body: { filterWords: ['Patate'] } })).status, 401);
  assert.equal((await call('PUT', '/api/admin/chat/settings', { headers: admin, body: { filterWords: ['Patate'] } })).status, 200);
  const filtered = await call('POST', '/api/chat/general/messages', { token: a.token, body: { text: 'Quelle pâtate ce pilier' } });
  assert.ok(!filtered.json.text.toLowerCase().includes('pâtate'), filtered.json.text);

  // Fermeture du salon : les membres ne peuvent plus écrire.
  await call('PUT', '/api/admin/chat/settings', { headers: admin, body: { generalClosed: true, closedMessage: 'Fermé pour la nuit' } });
  const closed = await call('POST', '/api/chat/general/messages', { token: b.token, body: { text: 'Encore une ?' } });
  assert.equal(closed.status, 403);
  assert.equal((await call('GET', '/api/chat/general/messages', { token: b.token })).json.closedMessage, 'Fermé pour la nuit');
  await call('PUT', '/api/admin/chat/settings', { headers: admin, body: { generalClosed: false, slowModeSeconds: 60 } });
  assert.equal((await call('POST', '/api/chat/general/messages', { token: b.token, body: { text: 'Un' } })).status, 429);

  const del = await call('DELETE', `/api/chat/messages/${m2.json.id}`, { token: b.token });
  assert.equal(del.status, 200);
  const after = await call('GET', '/api/chat/general/messages', { token: a.token });
  const gone = after.json.messages.find((m: { id: number }) => m.id === m2.json.id);
  assert.ok(!gone || gone.deleted);
});

test('amis, messages privés, blocage et suppression de compte', async () => {
  const { call, signup, db } = await setup();
  const a = await signup('Alice');
  const b = await signup('Bruno');
  const c = await signup('Chloe');

  assert.equal((await call('POST', `/api/dm/${b.id}/messages`, { token: a.token, body: { text: 'Coucou' } })).status, 403);

  const req = await call('POST', '/api/friends/requests', { token: a.token, body: { username: 'bruno' } });
  assert.equal(req.json.status, 'sent');
  assert.equal((await call('POST', '/api/friends/requests', { token: a.token, body: { username: 'Bruno' } })).status, 400);
  assert.equal((await call('POST', `/api/friends/requests/${req.json.request.id}/accept`, { token: c.token })).status, 403);

  const summary = await call('GET', '/api/notifications/summary', { token: b.token });
  assert.equal(summary.json.friendRequests, 1);

  assert.equal((await call('POST', `/api/friends/requests/${req.json.request.id}/accept`, { token: b.token })).status, 200);
  const friends = await call('GET', '/api/friends', { token: a.token });
  assert.deepEqual(friends.json.friends.map((f: { username: string }) => f.username), ['Bruno']);

  const dm = await call('POST', `/api/dm/${b.id}/messages`, { token: a.token, body: { text: 'Mercato ce soir ?' } });
  assert.equal(dm.status, 200);
  await call('POST', `/api/dm/${b.id}/messages`, { token: a.token, body: { text: 'Allô ?' } });
  assert.equal((await call('GET', '/api/notifications/summary', { token: b.token })).json.dmUnread, 2);
  const dmNotifs = db.prepare("SELECT COUNT(*) AS n FROM user_notifications WHERE user_id = ? AND kind = 'dm'").get(b.id) as { n: number };
  assert.equal(dmNotifs.n, 1);

  const conv = await call('GET', `/api/dm/${a.id}/messages`, { token: b.token });
  assert.equal(conv.json.messages.length, 2);
  assert.equal(conv.json.canWrite, true);
  assert.equal((await call('GET', '/api/notifications/summary', { token: b.token })).json.dmUnread, 0);
  assert.equal((await call('GET', `/api/dm/${b.id}/messages`, { token: c.token })).json.messages.length, 0);

  const profile = await call('GET', `/api/users/${b.id}`, { token: a.token });
  assert.equal(profile.status, 200);
  assert.equal(profile.json.password_hash, undefined);
  const search = await call('GET', '/api/users?q=chl', { token: a.token });
  assert.ok(JSON.stringify(search.json).includes('Chloe'));
  assert.ok(!JSON.stringify(search.json).includes('password'));

  // Blocage : plus de messages privés, profil caché pour la personne bloquée.
  assert.equal((await call('POST', `/api/users/${a.id}/block`, { token: b.token })).status, 200);
  assert.equal((await call('POST', `/api/dm/${b.id}/messages`, { token: a.token, body: { text: 'Hé' } })).status, 403);
  assert.equal((await call('GET', `/api/users/${b.id}`, { token: a.token })).status, 404);
  assert.equal((await call('POST', '/api/friends/requests', { token: a.token, body: { username: 'Bruno' } })).status, 403);
  assert.equal((await call('DELETE', `/api/users/${a.id}/block`, { token: b.token })).status, 200);

  // Suppression du compte : ses messages, amitiés et demandes partent avec lui.
  await call('POST', '/api/chat/general/messages', { token: a.token, body: { text: 'Je m’en vais' } });
  await call('POST', '/api/friends/requests', { token: a.token, body: { username: 'Chloe' } });
  assert.equal((await call('POST', '/api/me/delete', { token: a.token, body: { password: 'motdepasse123' } })).status, 200);
  for (const [table, col] of [
    ['chat_messages', 'user_id'],
    ['direct_messages', 'from_id'],
    ['friend_requests', 'from_id'],
    ['friendships', 'user_a'],
  ]) {
    const n = (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${col} = ?`).get(a.id) as { n: number }).n;
    assert.equal(n, 0, table);
  }
  assert.equal((await call('GET', '/api/friends', { token: b.token })).json.friends.length, 0);
});

test('modération : signalement, permissions, rôles et sourdine', async () => {
  const { call, signup, admin } = await setup();
  const a = await signup('Alice');
  const b = await signup('Bruno');
  const m = await signup('Modo');

  const msg = await call('POST', '/api/chat/general/messages', { token: b.token, body: { text: 'Message limite' } });
  const rep = await call('POST', `/api/chat/messages/${msg.json.id}/report`, { token: a.token, body: { reason: 'Insultant' } });
  assert.equal(rep.status, 200);

  assert.equal((await call('GET', '/api/mod/reports', { token: m.token })).status, 403);
  assert.equal((await call('POST', `/api/mod/users/${b.id}/mute`, { token: m.token, body: { minutes: 10 } })).status, 403);

  // L'admin donne le rôle modo.
  assert.equal((await call('PATCH', `/api/admin/users/${m.id}/role`, { body: { role: 'modo' } })).status, 401);
  assert.equal((await call('PATCH', `/api/admin/users/${m.id}/role`, { headers: admin, body: { role: 'modo', permissions: ['inconnue'] } })).status, 400);
  const role = await call('PATCH', `/api/admin/users/${m.id}/role`, { headers: admin, body: { role: 'modo', permissions: ['leagues.manage'] } });
  assert.equal(role.status, 200);
  const me = await call('GET', '/api/me', { token: m.token });
  assert.equal(me.json.role, 'modo');
  assert.ok(me.json.permissions.includes('chat.mute'));
  assert.ok(me.json.permissions.includes('leagues.manage'));
  assert.ok(!me.json.permissions.includes('inconnue'));

  const reports = await call('GET', '/api/mod/reports', { token: m.token });
  assert.equal(reports.json.reports.length, 1);
  assert.equal(reports.json.reports[0].author, 'Bruno');

  const resolved = await call('POST', `/api/mod/reports/${reports.json.reports[0].id}/resolve`, { token: m.token, body: { action: 'delete_mute', minutes: 30 } });
  assert.equal(resolved.status, 200);
  const muted = await call('GET', '/api/me', { token: b.token });
  assert.ok(muted.json.mutedUntil);
  assert.equal((await call('POST', '/api/chat/general/messages', { token: b.token, body: { text: 'Je parle quand même' } })).status, 403);

  // Un modo ne peut pas sanctionner un autre modo ni lui-même.
  assert.equal((await call('POST', `/api/mod/users/${m.id}/mute`, { token: m.token, body: { minutes: 5 } })).status, 400);
  await call('PATCH', `/api/admin/users/${a.id}/role`, { headers: admin, body: { role: 'modo' } });
  assert.equal((await call('POST', `/api/mod/users/${a.id}/mute`, { token: m.token, body: { minutes: 5 } })).status, 403);

  assert.equal((await call('DELETE', `/api/mod/users/${b.id}/mute`, { token: m.token })).status, 200);
  assert.equal((await call('GET', '/api/me', { token: b.token })).json.mutedUntil, null);

  const journal = await call('GET', '/api/admin/journal?type=moderation', { headers: admin });
  assert.ok(journal.json.entries?.length ?? journal.json.items?.length ?? journal.json.rows?.length, JSON.stringify(journal.json).slice(0, 200));
});

test('console admin : serveur, redémarrage, base de données, joueurs, statistiques', async () => {
  const { call, signup, admin } = await setup();
  const { setRestartHandler } = await import('../src/routes/adminplus.ts');
  const a = await signup('Alice');

  for (const url of ['/api/admin/server', '/api/admin/statistiques', '/api/admin/db/tables', '/api/admin/journal', '/api/admin/permissions']) {
    assert.equal((await call('GET', url)).status, 401, url);
    assert.equal((await call('GET', url, { token: a.token })).status, 401, url);
    assert.equal((await call('GET', url, { headers: admin })).status, 200, url);
  }

  let restarted = 0;
  setRestartHandler(() => {
    restarted++;
  });
  try {
    assert.equal((await call('POST', '/api/admin/redemarrer')).status, 401);
    assert.equal(restarted, 0);
    const r = await call('POST', '/api/admin/redemarrer', { headers: admin });
    assert.equal(r.json.ok, true);
    assert.equal(restarted, 1);
  } finally {
    setRestartHandler(null);
  }

  const tables = await call('GET', '/api/admin/db/tables', { headers: admin });
  const users = tables.json.tables.find((t: { name: string }) => t.name === 'users');
  assert.ok(users);
  assert.ok(!users.columns.some((c: { name: string }) => c.name === 'password_hash'));
  const rows = await call('GET', '/api/admin/db/tables/users', { headers: admin });
  assert.equal(rows.json.total, 1);
  assert.ok(!JSON.stringify(rows.json).includes('password_hash'));
  assert.equal((await call('GET', '/api/admin/db/tables/pas_une_table', { headers: admin })).status, 404);
  assert.equal((await call('GET', '/api/admin/db/tables/users%22%3B--', { headers: admin })).status, 400);

  assert.equal((await call('POST', '/api/admin/players/reset', { headers: admin, body: { mode: 'demo', confirm: 'REINITIALISER' } })).status, 200);
  const players = await call('GET', '/api/admin/db/tables/real_players?pageSize=5', { headers: admin });
  assert.ok(players.json.total > 0);
  assert.equal((await call('POST', '/api/admin/players/remove-all', { headers: admin, body: { confirm: 'oui' } })).status, 400);
  const removed = await call('POST', '/api/admin/players/remove-all', { headers: admin, body: { confirm: 'RETIRER TOUS LES JOUEURS' } });
  assert.equal(removed.status, 200);
  assert.equal(removed.json.removed, players.json.total);
  assert.equal((await call('POST', '/api/admin/players/reset', { headers: admin, body: { mode: 'demo' } })).status, 400);
  const reset = await call('POST', '/api/admin/players/reset', { headers: admin, body: { mode: 'demo', confirm: 'REINITIALISER' } });
  assert.equal(reset.status, 200);
  assert.ok((await call('GET', '/api/admin/db/tables/real_players?pageSize=5', { headers: admin })).json.total > 0);

  const stats = await call('GET', '/api/admin/statistiques', { headers: admin });
  assert.equal(stats.status, 200);
  const full = await call('GET', `/api/admin/users/${a.id}/full`, { headers: admin });
  assert.equal(full.json.user?.username, 'Alice', JSON.stringify(full.json).slice(0, 300));
  assert.ok(!JSON.stringify(full.json).includes('password_hash'));
  for (const room of ['all', 'general', 'ligues']) {
    assert.equal((await call('GET', `/api/admin/chat/messages?room=${room}&q=salut&userId=${a.id}`, { headers: admin })).status, 200, room);
  }
  assert.equal((await call('GET', '/api/admin/chat/reports?status=all', { headers: admin })).status, 200);
  assert.equal((await call('GET', '/api/admin/photos/fill', { headers: admin })).status, 200);
  assert.equal((await call('GET', `/api/admin/journal?userId=${a.id}&q=Alice`, { headers: admin })).status, 200);
  for (const t of tables.json.tables) assert.equal((await call('GET', `/api/admin/db/tables/${t.name}?q=a&sort=id&dir=asc`, { headers: admin })).status, 200, t.name);
});
