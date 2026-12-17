// Mises à jour à distance de l'appli (protocole Expo Updates v1).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';

const sha = (b: Buffer | string) => createHash('sha256').update(b).digest('base64url');

function parseMultipart(contentType: string, body: string) {
  const boundary = /boundary=([^;]+)/.exec(contentType)![1];
  const parts: Record<string, unknown> = {};
  for (const chunk of body.split(`--${boundary}`)) {
    const m = /name="([^"]+)"[\s\S]*?\r\n\r\n([\s\S]*)\r\n$/.exec(chunk);
    if (m) parts[m[1]] = JSON.parse(m[2]);
  }
  return parts;
}

test('mises à jour : manifeste, fichiers, versions inconnues', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bremus-ota-'));
  process.env.DATABASE_PATH = join(dir, 'bremus.db');
  const root = join(dir, 'pub');
  const upd = join(root, '1.0.0', 'abc123');
  mkdirSync(join(upd, '_expo/static/js/android'), { recursive: true });
  mkdirSync(join(upd, 'assets'), { recursive: true });
  const bundle = Buffer.from('console.log("bremus");'.repeat(200));
  const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
  writeFileSync(join(upd, '_expo/static/js/android/entry-1.hbc'), bundle);
  writeFileSync(join(upd, 'assets/0a1b'), image);
  writeFileSync(
    join(upd, 'metadata.json'),
    JSON.stringify({ version: 0, bundler: 'metro', fileMetadata: { android: { bundle: '_expo/static/js/android/entry-1.hbc', assets: [{ path: 'assets/0a1b', ext: 'png' }] } } }),
  );
  writeFileSync(join(upd, 'expoConfig.json'), JSON.stringify({ name: 'Mon Brémus', version: '1.0.0' }));
  process.env.UPDATES_DIR = root;

  const { buildApp } = await import('../src/app.ts');
  const { openDb } = await import('../src/db.ts');
  const app = buildApp({ db: openDb(':memory:') });
  const headers = {
    'expo-protocol-version': '1',
    'expo-platform': 'android',
    'expo-runtime-version': '1.0.0',
    accept: 'multipart/mixed,application/expo+json,application/json',
  };

  const r = await app.inject({ method: 'GET', url: '/api/updates/manifest', headers });
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['expo-protocol-version'], '1');
  assert.equal(r.headers['expo-sfv-version'], '0');
  assert.match(String(r.headers['content-type']), /^multipart\/mixed; boundary=/);
  const parts = parseMultipart(String(r.headers['content-type']), r.body) as { manifest: any; extensions: any };
  const m = parts.manifest;
  assert.match(m.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(m.runtimeVersion, '1.0.0');
  assert.equal(m.launchAsset.hash, sha(bundle));
  assert.equal(m.launchAsset.contentType, 'application/javascript');
  assert.equal(m.assets.length, 1);
  assert.equal(m.assets[0].hash, sha(image));
  assert.equal(m.assets[0].contentType, 'image/png');
  assert.equal(m.assets[0].fileExtension, '.png');
  assert.equal(m.extra.expoClient.name, 'Mon Brémus');
  assert.ok(!Number.isNaN(Date.parse(m.createdAt)));
  assert.deepEqual(parts.extensions, { assetRequestHeaders: {} });

  // Fichiers servis, avec le bon contenu (et compressés si demandé)
  const path = (u: string) => u.replace(/^https?:\/\/[^/]+/, '');
  const a = await app.inject({ method: 'GET', url: path(m.assets[0].url) });
  assert.equal(a.statusCode, 200);
  assert.equal(a.headers['content-type'], 'image/png');
  assert.equal(sha(a.rawPayload), sha(image));
  const l = await app.inject({ method: 'GET', url: path(m.launchAsset.url), headers: { 'accept-encoding': 'gzip, br' } });
  assert.equal(l.headers['content-encoding'], 'gzip');
  assert.equal(sha(gunzipSync(l.rawPayload)), sha(bundle));

  // Déjà à jour → directive « noUpdateAvailable »
  const same = await app.inject({ method: 'GET', url: '/api/updates/manifest', headers: { ...headers, 'expo-current-update-id': m.id } });
  assert.deepEqual(parseMultipart(String(same.headers['content-type']), same.body), { directive: { type: 'noUpdateAvailable' } });

  // Même contenu → même identifiant
  const again = await app.inject({ method: 'GET', url: '/api/updates/manifest', headers });
  assert.equal((parseMultipart(String(again.headers['content-type']), again.body) as any).manifest.id, m.id);

  // Runtime inconnu, mauvaise plateforme, chemins piégés
  assert.equal((await app.inject({ method: 'GET', url: '/api/updates/manifest', headers: { ...headers, 'expo-runtime-version': '9.9.9' } })).statusCode, 404);
  assert.equal((await app.inject({ method: 'GET', url: '/api/updates/manifest', headers: { ...headers, 'expo-platform': 'ios' } })).statusCode, 400);
  assert.equal((await app.inject({ method: 'GET', url: '/api/updates/assets?runtime=1.0.0&update=abc123&file=../../../bremus.db' })).statusCode, 400);
  assert.equal((await app.inject({ method: 'GET', url: '/api/updates/assets?runtime=1.0.0&update=abc123&file=assets/absent' })).statusCode, 404);

  // Réponse JSON simple si le client ne veut pas de multipart
  const j = await app.inject({ method: 'GET', url: '/api/updates/manifest', headers: { ...headers, accept: 'application/expo+json' } });
  assert.equal(j.headers['content-type'], 'application/expo+json');
  assert.equal(j.json().id, m.id);
});
