// Photos des joueurs : téléversement, refus des non-images, service du fichier, suppression,
// recherche Wikimedia (fetch simulé : aucun accès réseau), import CSV et champ « photo » dans l'API.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { get, openDb, run } from '../src/db.ts';
import { seedDemoPlayers, seedGameweeks } from '../src/seed.ts';
import { photoPath } from '../src/top14/visages.ts';

const photos = mkdtempSync(join(tmpdir(), 'bremus-photos-'));
process.env.PHOTOS_DIR = photos;
process.env.WIKIMEDIA_DELAY_MS = '0';

/** Petit PNG valide (1×1 px). */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Remplace fetch par une fonction qui répond selon l'URL (et refuse tout le reste). */
function mockFetch(handler: (url: URL) => Response | undefined) {
  const calls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    calls.push(url.toString());
    const ua = new Headers(init?.headers).get('user-agent') ?? '';
    assert.match(ua, /^MonBremus\//, 'User-Agent générique envoyé');
    const res = handler(url);
    if (!res) throw new Error(`Réseau interdit dans les tests : ${url}`);
    return res;
  }) as typeof fetch;
  return calls;
}
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
const image = (buf: Buffer, type = 'image/png') => new Response(new Uint8Array(buf), { headers: { 'content-type': type } });

function setup({ demo = true } = {}) {
  const db = openDb(':memory:');
  seedGameweeks(db);
  if (demo) seedDemoPlayers(db);
  const app = buildApp({ db });
  async function call(method: string, url: string, opts: { token?: string; body?: unknown; admin?: boolean } = {}) {
    const res = await app.inject({
      method: method as 'GET',
      url,
      headers: { ...(opts.admin ? { 'x-admin-key': 'dev-admin' } : {}), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
      payload: opts.body as object | undefined,
    });
    let body: any = null;
    try {
      body = res.body ? JSON.parse(res.body) : null;
    } catch {
      body = null;
    }
    return { status: res.statusCode, json: body, res };
  }
  return { db, app, call };
}

test('photos : téléversement, service du fichier, crédit, refus, suppression et audit', async () => {
  const { db, call } = setup();
  const p = get<{ id: number; first_name: string; last_name: string }>(db, 'SELECT id, first_name, last_name FROM real_players ORDER BY id LIMIT 1')!;

  // Clé admin obligatoire
  assert.equal((await call('PUT', `/api/admin/players/${p.id}/photo`, { body: { image: PNG.toString('base64') } })).status, 401);
  assert.equal((await call('DELETE', `/api/admin/players/${p.id}/photo`)).status, 401);
  assert.equal((await call('POST', '/api/admin/photos/wikimedia', { body: {} })).status, 401);

  // Pas une image (texte, SVG) : refusé, rien n'est écrit
  const before = readdirSync(photos).length;
  const txt = await call('PUT', `/api/admin/players/${p.id}/photo`, { admin: true, body: { image: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString('base64') } });
  assert.equal(txt.status, 400);
  assert.match(txt.json.error, /JPEG, PNG ou WebP/);
  const big = await call('PUT', `/api/admin/players/${p.id}/photo`, { admin: true, body: { image: Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024)]).toString('base64') } });
  assert.equal(big.status, 400);
  assert.equal(readdirSync(photos).length, before);

  // Téléversement (data URL acceptée)
  const up = await call('PUT', `/api/admin/players/${p.id}/photo`, {
    admin: true,
    body: { image: `data:image/png;base64,${PNG.toString('base64')}`, credit: 'Photo : moi — CC BY 4.0' },
  });
  assert.equal(up.status, 200, JSON.stringify(up.json));
  assert.match(up.json.photo, /^\/photos\/\d+-[a-f0-9]{12}\.png$/);
  assert.equal(up.json.photo_credit, 'Photo : moi — CC BY 4.0');
  const file = up.json.photo.slice('/photos/'.length);
  assert.ok(existsSync(join(photos, file)));

  // Service du fichier : même domaine, cache long, nosniff
  const served = await call('GET', up.json.photo);
  assert.equal(served.status, 200);
  assert.equal(served.res.headers['content-type'], 'image/png');
  assert.equal(served.res.headers['x-content-type-options'], 'nosniff');
  assert.match(served.res.headers['cache-control'] as string, /max-age=31536000/);
  assert.deepEqual(served.res.rawPayload, PNG);
  for (const bad of ['..%2Fbremus.db', 'x.png', `${file}.svg`, '1-abc.png']) {
    assert.equal((await call('GET', `/photos/${bad}`)).status, 404, bad);
  }

  // Liste admin : vignette + filtre « sans photo »
  const list = await call('GET', `/api/admin/players?q=${encodeURIComponent(p.last_name)}`, { admin: true });
  assert.equal(list.json.rows.find((r: { id: number }) => r.id === p.id).photo, up.json.photo);
  const nophoto = await call('GET', '/api/admin/players?status=nophoto&pageSize=200', { admin: true });
  assert.ok(!nophoto.json.rows.some((r: { id: number }) => r.id === p.id));

  // Crédit modifié seul
  const cred = await call('PATCH', `/api/admin/players/${p.id}/photo`, { admin: true, body: { credit: 'Photo : Club amateur (autorisation écrite)' } });
  assert.equal(cred.status, 200);
  assert.equal(cred.json.photo_credit, 'Photo : Club amateur (autorisation écrite)');

  // Remplacement : l'ancien fichier est effacé
  const up2 = await call('PUT', `/api/admin/players/${p.id}/photo`, { admin: true, body: { image: JPEG.toString('base64') } });
  assert.equal(up2.status, 200);
  assert.match(up2.json.photo, /\.jpg$/);
  assert.ok(!existsSync(join(photos, file)));
  assert.equal((await call('GET', up.json.photo)).status, 404);

  // Suppression
  const del = await call('DELETE', `/api/admin/players/${p.id}/photo`, { admin: true });
  assert.equal(del.status, 200);
  assert.equal(del.json.photo, null);
  assert.ok(!existsSync(join(photos, up2.json.photo.slice('/photos/'.length))));
  assert.equal(get<{ photo_file: string | null }>(db, 'SELECT photo_file FROM real_players WHERE id = ?', [p.id])!.photo_file, null);

  // Journal d'audit : chaque action photo est tracée, sans le contenu de l'image
  const audit = (await call('GET', '/api/admin/audit?pageSize=50', { admin: true })).json.rows as { action: string; target: string; details: string | null }[];
  const actions = audit.map((r) => r.action);
  assert.ok(actions.includes('Photo de joueur ajoutée'));
  assert.ok(actions.includes('Crédit photo modifié'));
  assert.ok(actions.includes('Photo de joueur retirée'));
  const added = audit.find((r) => r.action === 'Photo de joueur ajoutée')!;
  assert.match(added.target, new RegExp(p.last_name));
  assert.ok(!(added.details ?? '').includes(PNG.toString('base64').slice(0, 30)), 'pas d’image dans le journal');
});

test('photos : champ « photo » dans les réponses de l’appli (mercato, effectif, compo, fiche)', async () => {
  const { db, call } = setup();
  const reg = (await call('POST', '/api/auth/register', { body: { username: 'alice', password: 'motdepasse', acceptTerms: true } })).json;
  const league = (await call('POST', '/api/leagues', { token: reg.token, body: { name: 'Ligue Photo', teamName: 'Les Objectifs' } })).json;
  const p = get<{ id: number; price: number }>(db, 'SELECT id, price FROM real_players ORDER BY price DESC LIMIT 1')!;
  const up = await call('PUT', `/api/admin/players/${p.id}/photo`, { admin: true, body: { image: PNG.toString('base64'), credit: 'Photo : X — CC0' } });
  assert.equal(up.status, 200);

  const players = (await call('GET', `/api/leagues/${league.id}/players`, { token: reg.token })).json as { id: number; photo: string | null }[];
  assert.equal(players.find((x) => x.id === p.id)!.photo, up.json.photo);
  assert.ok(players.some((x) => x.photo === null), 'null si pas de photo');

  const detail = (await call('GET', `/api/leagues/${league.id}/players/${p.id}`, { token: reg.token })).json;
  assert.equal(detail.player.photo, up.json.photo);
  assert.equal(detail.player.photo_credit, 'Photo : X — CC0');

  // Effectif et compo : on donne le joueur à alice directement
  const member = get<{ id: number }>(db, 'SELECT id FROM league_members WHERE league_id = ?', [league.id])!;
  run(db, 'INSERT INTO league_rosters (league_id, member_id, player_id, price) VALUES (?, ?, ?, ?)', [league.id, member.id, p.id, p.price]);
  const roster = (await call('GET', `/api/leagues/${league.id}/roster`, { token: reg.token })).json;
  assert.equal(roster.players[0].photo, up.json.photo);
  const lineup = await call('GET', `/api/leagues/${league.id}/lineup`, { token: reg.token });
  assert.equal(lineup.status, 200, JSON.stringify(lineup.json));
  assert.equal(lineup.json.roster[0].photo, up.json.photo);

  const search = (await call('GET', `/api/search?q=${encodeURIComponent(get<{ last_name: string }>(db, 'SELECT last_name FROM real_players WHERE id = ?', [p.id])!.last_name)}`, { token: reg.token })).json;
  assert.equal(search.players.find((x: { id: number }) => x.id === p.id)?.photo, up.json.photo);
});

test('photos : recherche Wikimedia (fetch simulé) — trouvée, introuvable, ambiguë', async () => {
  const { db, call } = setup({ demo: false });
  const add = (first: string, last: string) =>
    run(db, "INSERT INTO real_players (first_name, last_name, club, position, price) VALUES (?, ?, 'Club Test', 'DM', 10)", [first, last]).lastId;
  const found = add('Antoine', 'Dupont');
  const unknown = add('Jean', 'Inconnu');
  const twins = add('Pierre', 'Martin');

  const claims = (rugby: boolean, image?: string) => ({
    P31: [{ mainsnak: { datavalue: { value: { id: 'Q5' } } } }],
    ...(rugby ? { P106: [{ mainsnak: { datavalue: { value: { id: 'Q14089670' } } } }] } : {}),
    ...(image ? { P18: [{ mainsnak: { datavalue: { value: image } } }] } : {}),
  });
  const calls = mockFetch((url) => {
    const q = url.searchParams;
    if (url.hostname === 'www.wikidata.org' && q.get('action') === 'wbsearchentities') {
      const s = q.get('search');
      if (s === 'Antoine Dupont') return json({ search: [{ id: 'Q1', label: 'Antoine Dupont' }, { id: 'Q2', label: 'Antoine Dupontel' }, { id: 'Q3', label: 'Antoine Dupont' }] });
      if (s === 'Pierre Martin') return json({ search: [{ id: 'Q10', label: 'Pierre Martin' }, { id: 'Q11', label: 'Pierre Martin' }] });
      return json({ search: [] });
    }
    if (url.hostname === 'www.wikidata.org' && q.get('action') === 'wbgetentities') {
      const ids = q.get('ids')!.split('|');
      const all: Record<string, unknown> = {
        Q1: { claims: claims(true, 'Antoine Dupont 2023.jpg') },
        Q3: { claims: claims(false, 'Autre.jpg') }, // homonyme qui n'est pas rugbyman : ignoré
        Q10: { claims: claims(true) },
        Q11: { claims: { ...claims(false), P641: [{ mainsnak: { datavalue: { value: { id: 'Q5849' } } } }] } },
      };
      assert.ok(!ids.includes('Q2'), 'nom différent : pas retenu');
      return json({ entities: Object.fromEntries(ids.map((id) => [id, all[id]])) });
    }
    if (url.hostname === 'commons.wikimedia.org' && url.pathname === '/w/api.php') {
      assert.equal(q.get('titles'), 'File:Antoine Dupont 2023.jpg');
      return json({
        query: {
          pages: {
            '42': {
              imageinfo: [
                {
                  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Antoine_Dupont_2023.jpg',
                  extmetadata: { Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Photographe">Photographe</a>' }, LicenseShortName: { value: 'CC BY-SA 4.0' } },
                },
              ],
            },
          },
        },
      });
    }
    if (url.hostname === 'commons.wikimedia.org' && url.pathname.startsWith('/wiki/Special:FilePath/')) {
      assert.equal(q.get('width'), '256');
      return new Response(null, { status: 302, headers: { location: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Antoine_Dupont_2023.jpg/256px-Antoine_Dupont_2023.jpg' } });
    }
    if (url.hostname === 'upload.wikimedia.org') return image(JPEG, 'image/jpeg');
    return undefined;
  });

  const r = await call('POST', '/api/admin/photos/wikimedia', { admin: true, body: {} });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.checked, 3);
  assert.deepEqual(r.json.found.map((f: { id: number }) => f.id), [found]);
  assert.deepEqual(r.json.notFound, ['Jean Inconnu']);
  assert.equal(r.json.ambiguous.length, 1);
  assert.match(r.json.ambiguous[0], /Pierre Martin/);
  assert.equal(r.json.remaining, 0);
  assert.ok(calls.every((c) => /^https:\/\/(www\.wikidata\.org|commons\.wikimedia\.org|upload\.wikimedia\.org)\//.test(c)));

  const row = get<{ photo_file: string; photo_credit: string; photo_source: string }>(db, 'SELECT photo_file, photo_credit, photo_source FROM real_players WHERE id = ?', [found])!;
  assert.match(row.photo_file, /\.jpg$/);
  assert.equal(row.photo_credit, 'Photo : Photographe — CC BY-SA 4.0, Wikimedia Commons');
  assert.equal(row.photo_source, 'https://commons.wikimedia.org/wiki/File:Antoine_Dupont_2023.jpg');
  assert.ok(existsSync(join(photos, row.photo_file)));
  for (const id of [unknown, twins]) assert.equal(get<{ photo_file: string | null }>(db, 'SELECT photo_file FROM real_players WHERE id = ?', [id])!.photo_file, null);

  // 2e passage : le joueur trouvé n'est plus examiné ; curseur afterId respecté
  const again = await call('POST', '/api/admin/photos/wikimedia', { admin: true, body: { afterId: unknown } });
  assert.equal(again.json.checked, 1);
  const audit = (await call('GET', '/api/admin/audit', { admin: true })).json.rows as { action: string }[];
  assert.ok(audit.some((a) => a.action === 'Recherche de photos Wikimedia'));
});

test('photos : import CSV avec colonnes photo et credit_photo (compatible avec les anciens fichiers)', async () => {
  const { db, call } = setup({ demo: false });
  mockFetch((url) => {
    if (url.hostname === 'images.exemple.org' && url.pathname === '/ok.png') return image(PNG);
    if (url.hostname === 'images.exemple.org' && url.pathname === '/page.html') return new Response('<html></html>', { headers: { 'content-type': 'text/html' } });
    return undefined;
  });
  // Ancien format : aucune photo, rien ne change
  const old = await call('POST', '/api/admin/players/import', { admin: true, body: { csv: 'prenom;nom;club;poste;prix\nJean;Dupont;Stade Toulousain;DM;35' } });
  assert.equal(old.status, 200);
  assert.equal(old.json.upserted, 1);
  assert.equal(old.json.photos.saved, 0);

  const csv = [
    'prenom;nom;club;poste;prix;photo;credit_photo',
    'Jean;Dupont;Stade Toulousain;DM;35;https://images.exemple.org/ok.png;Photo : Club — autorisation',
    'Paul;Page;Stade Toulousain;AIL;20;https://images.exemple.org/page.html;',
    'Luc;Local;Stade Toulousain;AIL;20;http://127.0.0.1/secret.png;',
    'Marc;Ftp;Stade Toulousain;AIL;20;ftp://exemple.org/a.png;',
  ].join('\n');
  const r = await call('POST', '/api/admin/players/import', { admin: true, body: { csv } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.upserted, 4);
  assert.equal(r.json.photos.saved, 1);
  assert.equal(r.json.photos.errors.length, 3, JSON.stringify(r.json.photos.errors));
  const jean = get<{ photo_file: string; photo_credit: string; photo_source: string }>(db, "SELECT photo_file, photo_credit, photo_source FROM real_players WHERE last_name = 'Dupont'")!;
  assert.match(jean.photo_file, /\.png$/);
  assert.equal(jean.photo_credit, 'Photo : Club — autorisation');
  assert.equal(jean.photo_source, 'https://images.exemple.org/ok.png');

  // Réimport du même fichier : la photo n'est pas retéléchargée
  const again = await call('POST', '/api/admin/players/import', { admin: true, body: { csv } });
  assert.equal(again.json.photos.saved, 0);
  assert.equal(again.json.photos.unchanged, 1);
});

test('photos : cadrage sur le visage quand il est connu, visage dessiné pour les photos de groupe', () => {
  const page = 'https://commons.wikimedia.org/wiki/File:';
  assert.match(photoPath('12-0123456789ab.jpg', `${page}Emerick_Setiano_2023-11-18.jpg`)!, /^\/photos\/12-0123456789ab\.jpg#\d+,\d+,\d+,\d+$/);
  assert.match(photoPath('12-0123456789ab.jpg', `${page}BrianAlainu%27uese2023(cropped).jpg`)!, /#/, 'adresse encodée');
  assert.equal(photoPath('12-0123456789ab.jpg', `${page}UBB-RCV_2025_002.jpg`), null);
  assert.equal(photoPath('12-0123456789ab.jpg', null), '/photos/12-0123456789ab.jpg', 'photo envoyée par l’admin');
  assert.equal(photoPath('12-0123456789ab.jpg', `${page}Inconnue.jpg`), '/photos/12-0123456789ab.jpg');
  assert.equal(photoPath(null, `${page}Emerick_Setiano_2023-11-18.jpg`), null);
  const faces = JSON.parse(readFileSync(new URL('../src/top14/visages.json', import.meta.url), 'utf8')) as Record<string, number[] | null>;
  for (const [name, f] of Object.entries(faces)) if (f) assert.ok(f.length === 4 && f[0] + f[2] <= 1001 && f[1] + f[3] <= 1001 && f[2] > 0 && f[3] > 0, name);
});
