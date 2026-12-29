// Site de présentation (pages, SEO, redirections) et outils de modération de l'admin.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { all, openDb, run } from '../src/db.ts';
import { purgeOldRecords } from '../src/services/journal.ts';
import { PAGES } from '../src/site.ts';

test('site : pages, SEO, redirections, appli sous /jouer/', async () => {
  const web = join(tmpdir(), `bremus-web-${process.pid}`);
  mkdirSync(join(web, '_expo'), { recursive: true });
  writeFileSync(join(web, 'index.html'), '<!doctype html><title>appli</title><div id="root"></div>');
  writeFileSync(join(web, '_expo', 'app.js'), 'console.log(1)');
  const app = buildApp({ db: openDb(':memory:'), webDir: web });
  const get = (url: string) => app.inject({ method: 'GET', url });

  for (const p of PAGES) {
    const r = await get(p.path);
    assert.equal(r.statusCode, 200, p.path);
    assert.match(r.headers['content-type'] as string, /text\/html/);
    assert.equal((r.body.match(/<h1[\s>]/g) ?? []).length, 1, `un seul h1 sur ${p.path}`);
    assert.match(r.body, /<meta name="description" content="[^"]{50,}"/, `description sur ${p.path}`);
    assert.match(r.body, /<link rel="canonical" href="http:\/\/localhost:3000/);
    assert.doesNotMatch(r.body, /\{\{[A-Z_]+\}\}/, `variable non remplacée sur ${p.path}`);
    assert.ok(r.headers['content-security-policy']);
    for (const m of r.body.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) JSON.parse(m[1]);
  }

  const robots = await get('/robots.txt');
  assert.match(robots.body, /Sitemap: http:\/\/localhost:3000\/sitemap\.xml/);
  const sitemap = await get('/sitemap.xml');
  assert.equal((sitemap.body.match(/<url>/g) ?? []).length, PAGES.length);
  assert.doesNotMatch(sitemap.body, /jouer|admin|404/);

  // Anciennes adresses
  assert.equal((await get('/legal/terms.html')).headers.location, '/cgu');
  assert.equal((await get('/legal/privacy.html')).statusCode, 301);
  assert.equal((await get('/?source=twa')).headers.location, '/jouer/?source=twa');
  assert.equal((await get('/league/3?x=1')).headers.location, '/jouer/league/3?x=1');
  assert.equal((await get('/regles/')).headers.location, '/regles');

  // Appli web sous /jouer/ (routes de l'appli → index.html, jamais indexée)
  const appli = await get('/jouer/league/3');
  assert.equal(appli.statusCode, 200);
  assert.match(appli.body, /id="root"/);
  assert.equal(appli.headers['x-robots-tag'], 'noindex');
  for (const r of [appli, await get('/jouer/')]) assert.match(r.headers['content-security-policy'] as string, /script-src 'self';/);
  assert.equal((await get('/jouer/_expo/app.js')).statusCode, 200);
  assert.equal((await get('/jouer/jouer')).headers.location, '/jouer/parties');
  assert.equal((await get('/jouer/_expo/absent.js')).statusCode, 404);

  // Liens d'invitation ouverts par l'appli Android
  const liens = (await get('/.well-known/assetlinks.json')).json();
  assert.equal(liens[0].target.package_name, 'com.lipmo.bremus');
  assert.match(liens[0].target.sha256_cert_fingerprints[0], /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);

  // Page introuvable et API
  const absent = await get('/nimporte-quoi');
  assert.equal(absent.statusCode, 404);
  assert.match(absent.body, /noindex/);
  assert.equal((await get('/api/absent')).json().error, 'Introuvable');
  // Les fragments bruts ne sont pas servis
  assert.equal((await get('/site/pages/cgu.html')).statusCode, 404);
  assert.equal((await get('/site/style.css')).statusCode, 200);
  // Ancien service worker : se retire tout seul
  assert.match((await get('/sw.js')).body, /unregister/);
  assert.equal((await get('/admin')).headers['x-robots-tag'], 'noindex, nofollow');
});

test('site : questions de la FAQ dans les données structurées, passages conditionnels', async () => {
  const app = buildApp({ db: openDb(':memory:') });
  const body = async (url: string) => (await app.inject({ method: 'GET', url })).body;
  const faq = await body('/faq');
  const ld = [...faq.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).find((d) => d['@type'] === 'FAQPage');
  assert.equal(ld.mainEntity.length, (faq.match(/<summary>/g) ?? []).length);
  assert.ok(ld.mainEntity.length > 20 && ld.mainEntity.every((q: { name: string; acceptedAnswer: { text: string } }) => q.name.endsWith('?') && q.acceptedAnswer.text.length > 20 && !/[<{]/.test(q.name + q.acceptedAnswer.text)));
  // Appli absente de Google Play et mentions légales vides sur un serveur neuf.
  for (const p of PAGES) assert.doesNotMatch(await body(p.path), /\{\{|play\.google\.com/, p.path);
  assert.match(await body('/mentions-legales'), /à compléter par l’hébergeur/);
});

test('ménage : les vieilles notifications s’effacent, les récentes restent', () => {
  const db = openDb(':memory:');
  run(db, "INSERT INTO users (id, username, password_hash, accepted_terms_at) VALUES (1, 'marcel', 'x', '2026-01-01')");
  for (const [k, days] of [['vieille', 200], ['recente', 10]] as const) {
    run(db, "INSERT INTO user_notifications (user_id, kind, title, created_at) VALUES (1, 'league', ?, ?)", [k, new Date(Date.now() - days * 86_400_000).toISOString()]);
  }
  purgeOldRecords(db);
  assert.deepEqual(all<{ title: string }>(db, 'SELECT title FROM user_notifications').map((n) => n.title), ['recente']);
});

test('admin : supprimer un compte et modérer le Comptoir', async () => {
  const app = buildApp({ db: openDb(':memory:') });
  const admin = { 'x-admin-key': 'dev-admin' };
  const call = async (method: string, url: string, opts: { token?: string; body?: object; headers?: Record<string, string> } = {}) => {
    const r = await app.inject({
      method: method as 'GET',
      url,
      headers: { ...(opts.headers ?? {}), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
      payload: opts.body,
    });
    return { status: r.statusCode, json: r.body ? r.json() : null };
  };
  const t1 = (await call('POST', '/api/auth/register', { body: { username: 'alice', password: 'motdepasse', acceptTerms: true } })).json.token;
  const t2 = (await call('POST', '/api/auth/register', { body: { username: 'bruno', password: 'motdepasse', acceptTerms: true } })).json.token;
  const league = (await call('POST', '/api/leagues', { token: t1, body: { name: 'Test', teamName: 'Les A' } })).json;
  await call('POST', '/api/leagues/join', { token: t2, body: { code: league.invite_code, teamName: 'Les B' } });
  await call('POST', `/api/leagues/${league.id}/messages`, { token: t2, body: { body: 'message à retirer' } });
  await call('POST', `/api/leagues/${league.id}/messages`, { token: t1, body: { body: 'deuxième message' } });

  assert.equal((await call('GET', '/api/admin/messages')).status, 401, 'clé admin obligatoire');
  const msgs = (await call('GET', '/api/admin/messages', { headers: admin })).json;
  assert.equal(msgs.length, 2);
  const alice = msgs.find((m: { username: string }) => m.username === 'alice');
  assert.equal((await call('DELETE', `/api/admin/messages/${alice.id}`, { headers: admin })).status, 200);
  assert.equal((await call('DELETE', `/api/admin/messages/${alice.id}`, { headers: admin })).status, 400);
  assert.equal((await call('GET', '/api/admin/messages', { headers: admin })).json.length, 1);

  const users = (await call('GET', '/api/admin/users', { headers: admin })).json;
  const bruno = users.find((u: { username: string }) => u.username === 'bruno');
  const del = await call('DELETE', `/api/admin/users/${bruno.id}`, { headers: admin });
  assert.equal(del.json.username, 'bruno');
  assert.equal((await call('GET', '/api/me', { token: t2 })).status, 401, 'jeton du compte supprimé refusé');
  // Ses messages du Comptoir sont effacés ; pendant le mercato, son équipe disparaît aussi
  assert.equal((await call('GET', '/api/admin/messages', { headers: admin })).json.length, 0);
  const detail = (await call('GET', `/api/leagues/${league.id}`, { token: t1 })).json;
  assert.deepEqual(detail.members.map((m: { team_name: string }) => m.team_name), ['Les A']);
});

test('APK déposé sur le serveur : proposé sur le site, téléchargement avec reprise, rien d’autre n’est servi', async () => {
  const apk = mkdtempSync(join(tmpdir(), 'bremus-apk-'));
  process.env.APK_DIR = apk;
  writeFileSync(join(apk, 'mon-bremus-1.9.0.apk'), 'ancien');
  writeFileSync(join(apk, 'mon-bremus-99.10.0.apk'), 'PK-contenu');
  writeFileSync(join(apk, 'secret.txt'), 'non');
  const app = buildApp({ db: openDb(':memory:') });
  const get = (url: string, headers = {}) => app.inject({ method: 'GET', url, headers });
  const { latest } = (await get('/api/app-version')).json();
  assert.equal(latest.version, '99.10.0');
  assert.match(latest.apkUrl, /\/telecharger\/mon-bremus-99\.10\.0\.apk$/);
  assert.match((await get('/installer')).body, /href="[^"]*\/telecharger\/mon-bremus-99\.10\.0\.apk"/);
  const file = await get('/telecharger/mon-bremus-99.10.0.apk');
  assert.equal(file.body, 'PK-contenu');
  assert.equal(file.headers['content-type'], 'application/vnd.android.package-archive');
  assert.match(file.headers['content-disposition'] as string, /attachment/);
  assert.equal((await get('/telecharger/mon-bremus-99.10.0.apk', { range: 'bytes=3-' })).body, 'contenu');
  for (const u of ['/telecharger/secret.txt', '/telecharger/', '/telecharger/..%2fsecret.txt', '/telecharger/mon-bremus-2.0.0.apk']) assert.equal((await get(u)).statusCode, 404, u);
  delete process.env.APK_DIR;
});
