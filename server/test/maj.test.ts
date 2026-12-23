// Mises à jour du serveur depuis l'appli (mode développeur) : état et demande de mise à jour.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('maj : réservé à l\'admin, état GitHub, dépôt de la demande', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bremus-maj-'));
  process.env.DATABASE_PATH = join(dir, 'bremus.db');
  process.env.BREMUS_COMMIT = 'abc123';
  const vraiFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL) => {
    const u = String(url);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.endsWith('/releases/latest')) return json({ tag_name: 'v0.5.0', html_url: 'https://x/r', published_at: '2026-12-17T00:00:00Z', assets: [] });
    if (u.includes('/commits/')) return json({ sha: 'def456', html_url: 'https://x/c', commit: { message: 'Nouveautés\n\ndétail', committer: { date: '2026-12-17T10:00:00Z' } } });
    return json({ default_branch: 'main' });
  }) as typeof fetch;
  try {
    const { buildApp } = await import('../src/app.ts');
    const { openDb } = await import('../src/db.ts');
    const { config } = await import('../src/config.ts');
    const app = buildApp({ db: openDb(':memory:') });
    const admin = { 'x-admin-key': config.adminKey };

    assert.equal((await app.inject({ method: 'GET', url: '/api/admin/maj' })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: '/api/admin/maj' })).statusCode, 401);

    const etat = (await app.inject({ method: 'GET', url: '/api/admin/maj?rafraichir=1', headers: admin })).json();
    assert.equal(etat.serveur.commit, 'abc123');
    assert.equal(etat.github.sha, 'def456');
    assert.equal(etat.github.message, 'Nouveautés');
    assert.equal(etat.aJour, false);
    assert.equal(etat.demande, null);

    const r = await app.inject({ method: 'POST', url: '/api/admin/maj', headers: admin });
    assert.equal(r.statusCode, 200);
    const fichier = join(config.databasePath, '..', 'maj-demandee');
    assert.ok(existsSync(fichier));
    assert.equal(readFileSync(fichier, 'utf8'), r.json().demande);
    assert.equal((await app.inject({ method: 'GET', url: '/api/admin/maj', headers: admin })).json().demande, r.json().demande);

    // Pendant l'installation, le script de l'hôte remplace la demande par un témoin : ce n'est pas encore fini.
    const lire = async () => (await app.inject({ method: 'GET', url: '/api/admin/maj', headers: admin })).json();
    const temoin = join(config.databasePath, '..', 'maj-en-cours');
    renameSync(fichier, temoin);
    assert.deepEqual([(await lire()).demande, (await lire()).enCours], [r.json().demande, true]);
    writeFileSync(temoin, new Date(Date.now() - 3600_000).toISOString());
    assert.deepEqual([(await lire()).demande, (await lire()).enCours], [null, false]);
  } finally {
    globalThis.fetch = vraiFetch;
  }
});
