// MCP : connexion OAuth avec la clé admin, refus de tout le reste, outils, révocation.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { FastifyInstance } from 'fastify';

const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
const realFetch = globalThis.fetch;
let app: FastifyInstance;
let dir: string;
let adminKey: string;
let restarted = 0;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'bremus-mcp-'));
  process.env.DATABASE_PATH = join(dir, 'bremus.db');
  process.env.BREMUS_COMMIT = 'abc1234567';
  const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
  const commit = (sha: string, message: string) => ({ sha, html_url: 'https://x/c', commit: { message, committer: { date: '2026-12-17T10:00:00Z' } } });
  globalThis.fetch = (async (url: string | URL) => {
    const u = String(url);
    if (u.endsWith('/releases/latest')) return json({ tag_name: 'v1.0.0', html_url: 'https://x/r', published_at: '2026-12-17T00:00:00Z', assets: [] });
    if (u.includes('/compare/')) return json({ commits: [commit('def4567890', 'Vrais joueurs')] });
    if (u.includes('/commits?')) return json([commit('def4567890', 'Vrais joueurs'), commit('abc1234567', 'Avant')]);
    if (u.includes('/commits/')) return json(commit('def4567890', 'Vrais joueurs'));
    return json({ default_branch: 'main' });
  }) as typeof fetch;
  const [{ buildApp }, { openDb }, { config }, { setRestartHandler }] = await Promise.all([import('../src/app.ts'), import('../src/db.ts'), import('../src/config.ts'), import('../src/routes/adminplus.ts')]);
  adminKey = config.adminKey;
  setRestartHandler(() => { restarted++; });
  app = buildApp({ db: openDb(':memory:') });
});
after(() => {
  globalThis.fetch = realFetch;
});

const form = (url: string, body: Record<string, string>, ip = '1.1.1.1') =>
  app.inject({ method: 'POST', url, headers: { 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': ip }, payload: new URLSearchParams(body).toString() });
const register = (redirect_uris: string[] = [REDIRECT]) => app.inject({ method: 'POST', url: '/oauth/register', payload: { client_name: 'Claude <b>', redirect_uris } });

async function flow(ip = '2.2.2.2') {
  const client_id = (await register()).json().client_id as string;
  const verifier = randomBytes(32).toString('base64url');
  const params = { response_type: 'code', client_id, redirect_uri: REDIRECT, state: 'xyz', code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', resource: 'http://localhost:3000/mcp' };
  return { client_id, verifier, params, ip };
}
async function connect() {
  const f = await flow();
  const ok = await form('/oauth/authorize', { ...f.params, cle: adminKey }, f.ip);
  assert.equal(ok.statusCode, 302);
  const back = new URL(ok.headers.location as string);
  assert.equal(back.origin + back.pathname, REDIRECT);
  assert.equal(back.searchParams.get('state'), 'xyz');
  const code = back.searchParams.get('code')!;
  const t = await form('/oauth/token', { grant_type: 'authorization_code', code, client_id: f.client_id, redirect_uri: REDIRECT, code_verifier: f.verifier });
  assert.equal(t.statusCode, 200);
  return { ...f, code, tokens: t.json() as { access_token: string; refresh_token: string } };
}
const rpc = (token: string | null, method: string, params?: object, id: number | null = 1) =>
  app.inject({ method: 'POST', url: '/mcp', headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), accept: 'application/json, text/event-stream' }, payload: { jsonrpc: '2.0', ...(id === null ? {} : { id }), method, params } });
const call = async (token: string, name: string, args: object = {}) => {
  const r = (await rpc(token, 'tools/call', { name, arguments: args })).json().result;
  return { error: r.isError as boolean, text: r.content[0].text as string, data: r.isError ? null : JSON.parse(r.content[0].text) };
};

test('sans connexion : 401 et adresse de découverte, même avec la clé admin comme jeton', async () => {
  for (const t of [null, 'nimporte', adminKey]) {
    const r = await rpc(t, 'tools/list');
    assert.equal(r.statusCode, 401);
    assert.match(String(r.headers['www-authenticate']), /resource_metadata="[^"]+oauth-protected-resource\/mcp"/);
  }
  assert.equal((await app.inject({ method: 'GET', url: '/mcp' })).statusCode, 401);
  const meta = (await app.inject({ method: 'GET', url: '/.well-known/oauth-authorization-server' })).json();
  assert.deepEqual(meta.code_challenge_methods_supported, ['S256']);
});

test('inscription : seules les applis Claude et la machine locale sont admises comme retour', async () => {
  for (const u of ['https://mechant.fr/cb', 'https://claude.ai.mechant.fr/cb', 'http://claude.ai/cb', 'https://x@claude.ai/cb', 'javascript:alert(1)', 'pas une url']) assert.equal((await register([u])).statusCode, 400, u);
  assert.equal((await register([])).statusCode, 400);
  assert.equal((await register(['http://localhost:5123/callback'])).statusCode, 201);
});

test('page de connexion : protégée, nom échappé, mauvaise clé refusée puis essais bloqués', async () => {
  const f = await flow('3.3.3.3');
  const p = await app.inject({ method: 'GET', url: `/oauth/authorize?${new URLSearchParams(f.params)}` });
  assert.equal(p.statusCode, 200);
  assert.ok(p.body.includes('Claude &lt;b&gt;') && !p.body.includes('<b>&lt;'));
  assert.equal(p.headers['x-frame-options'], 'DENY');
  assert.match(String(p.headers['content-security-policy']), /form-action 'self' https:\/\/claude\.ai/);
  for (let i = 0; i < 8; i++) assert.equal((await form('/oauth/authorize', { ...f.params, cle: 'mauvaise' }, f.ip)).statusCode, 401);
  assert.equal((await form('/oauth/authorize', { ...f.params, cle: adminKey }, f.ip)).statusCode, 429);
  for (const bad of [{ redirect_uri: 'https://claude.ai/autre' }, { code_challenge_method: 'plain' }, { client_id: 'inconnu' }, { resource: 'https://ailleurs.fr/mcp' }]) {
    const r = await app.inject({ method: 'GET', url: `/oauth/authorize?${new URLSearchParams({ ...f.params, ...bad })}` });
    assert.equal(r.statusCode, 400);
    assert.equal(r.headers.location, undefined);
  }
});

test('jetons : code à usage unique, PKCE vérifié, renouvellement et révocation', async () => {
  const f = await flow();
  const code = new URL((await form('/oauth/authorize', { ...f.params, cle: adminKey }, '4.4.4.4')).headers.location as string).searchParams.get('code')!;
  const base = { grant_type: 'authorization_code', code, client_id: f.client_id, redirect_uri: REDIRECT };
  assert.equal((await form('/oauth/token', { ...base, code_verifier: 'x'.repeat(43) })).json().error, 'invalid_grant');
  assert.equal((await form('/oauth/token', { ...base, code_verifier: f.verifier })).json().error, 'invalid_grant');

  const c = await connect();
  assert.equal((await form('/oauth/token', { grant_type: 'authorization_code', code: c.code, client_id: c.client_id, code_verifier: c.verifier })).statusCode, 400);
  const r = await form('/oauth/token', { grant_type: 'refresh_token', refresh_token: c.tokens.refresh_token, client_id: c.client_id });
  assert.equal(r.statusCode, 200);
  assert.equal((await rpc(c.tokens.access_token, 'ping')).statusCode, 401);
  const access = r.json().access_token;
  assert.equal((await rpc(access, 'ping')).statusCode, 200);
  assert.equal((await form('/oauth/token', { grant_type: 'refresh_token', refresh_token: 'faux', client_id: c.client_id })).statusCode, 400);

  const admin = { 'x-admin-key': adminKey };
  assert.equal((await app.inject({ method: 'GET', url: '/api/admin/mcp' })).statusCode, 401);
  const list = (await app.inject({ method: 'GET', url: '/api/admin/mcp', headers: admin })).json();
  assert.ok(!JSON.stringify(list).includes('hash'));
  assert.equal((await app.inject({ method: 'DELETE', url: `/api/admin/mcp/${list.connexions[0].id}`, headers: admin })).statusCode, 200);
  assert.equal((await rpc(access, 'ping')).statusCode, 401);
});

test('protocole : initialisation, notification, outils décrits, erreurs propres', async () => {
  const { tokens: { access_token: t } } = await connect();
  const init = (await rpc(t, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } })).json().result;
  assert.equal(init.protocolVersion, '2025-06-18');
  assert.equal((await rpc(t, 'initialize', { protocolVersion: '2099-01-01' })).json().result.protocolVersion, '2025-11-25');
  const notif = await rpc(t, 'notifications/initialized', undefined, null);
  assert.equal(notif.statusCode, 202);
  assert.equal(notif.body, '');
  const { tools } = (await rpc(t, 'tools/list')).json().result;
  assert.ok(tools.length >= 14);
  for (const x of tools) assert.equal(x.inputSchema.type, 'object', x.name);
  assert.equal(tools.find((x: { name: string }) => x.name === 'lancer_mise_a_jour').annotations.readOnlyHint, false);
  assert.equal((await rpc(t, 'resources/list')).json().error.code, -32601);
  assert.equal((await rpc(t, 'tools/call', { name: 'constructor' })).json().error.code, -32602);
  assert.ok((await call(t, 'nouveautes', { nombre: 500 })).error);
});

test('outils : tous les outils de lecture répondent, sans mot de passe ni adresse IP', async () => {
  const { tokens: { access_token: t } } = await connect();
  await app.inject({ method: 'POST', url: '/api/auth/register', headers: { 'cf-connecting-ip': '9.8.7.6' }, payload: { username: 'kevin_12', password: 'motdepasse12', acceptTerms: true } });
  const { tools } = (await rpc(t, 'tools/list')).json().result;
  for (const x of tools.filter((y: { annotations: { readOnlyHint: boolean } }) => y.annotations.readOnlyHint)) {
    const r = await call(t, x.name);
    assert.equal(r.error, false, `${x.name} : ${r.text}`);
    assert.ok(!/9\.8\.7\.6|scrypt|password_hash/.test(r.text), x.name);
  }
  const maj = (await call(t, 'mise_a_jour')).data;
  assert.equal(maj.aJour, false);
  assert.deepEqual(maj.changementsEnAttente, ['def4567 Vrais joueurs']);
});

test('outils : mise à jour demandée une seule fois, annonce, sauvegarde, redémarrage', async () => {
  const { tokens: { access_token: t } } = await connect();
  assert.equal((await call(t, 'lancer_mise_a_jour')).data.lancee, true);
  assert.ok(existsSync(join(dir, 'maj-demandee')));
  assert.equal((await call(t, 'lancer_mise_a_jour')).data.lancee, false);
  await call(t, 'annonce', { message: 'Tournée générale', niveau: 'info' });
  assert.equal((await app.inject({ method: 'GET', url: '/api/announcement' })).json().announcement.message, 'Tournée générale');
  await call(t, 'annonce', { message: '' });
  assert.equal((await app.inject({ method: 'GET', url: '/api/announcement' })).json().announcement, null);
  assert.match((await call(t, 'sauvegarder')).data.fichier, /^admin-/);
  await call(t, 'redemarrer');
  assert.equal(restarted, 1);
});
