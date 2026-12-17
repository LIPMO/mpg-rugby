// Console d'administration v0.4 : auth, suspension, maintenance, annonce, audit, ligues, joueurs, stats, sauvegardes.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildApp } from '../src/app.ts';
import { all, get, openDb } from '../src/db.ts';
import { seedDemoPlayers, seedGameweeks } from '../src/seed.ts';

const backups = mkdtempSync(join(tmpdir(), 'bremus-sauvegardes-'));
process.env.BACKUP_DIR = backups;

function setup() {
  const db = openDb(':memory:');
  seedGameweeks(db);
  seedDemoPlayers(db);
  const app = buildApp({ db });
  const admin = { 'x-admin-key': 'dev-admin' };
  async function call(method: string, url: string, opts: { token?: string; body?: unknown; admin?: boolean } = {}) {
    const res = await app.inject({
      method: method as 'GET',
      url,
      headers: { ...(opts.admin ? admin : {}), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
      payload: opts.body as object | undefined,
    });
    let json: unknown = null;
    try {
      json = res.body ? JSON.parse(res.body) : null;
    } catch {
      json = null;
    }
    return { status: res.statusCode, json: json as any, res };
  }
  const registerUser = async (username: string) =>
    (await call('POST', '/api/auth/register', { body: { username, password: 'motdepasse', acceptTerms: true } })).json;
  return { db, app, call, registerUser };
}

test('admin : clé obligatoire sur toutes les nouvelles routes', async () => {
  const { call } = setup();
  for (const [m, u] of [
    ['GET', '/api/admin/dashboard'], ['GET', '/api/admin/health'], ['GET', '/api/admin/accounts'], ['GET', '/api/admin/players'],
    ['GET', '/api/admin/audit'], ['GET', '/api/admin/backups'], ['POST', '/api/admin/backups'], ['PUT', '/api/admin/maintenance'],
    ['GET', '/api/admin/backups/x.db'], ['POST', '/api/admin/users/1/suspend'], ['GET', '/api/admin/leagues/1'],
  ]) {
    assert.equal((await call(m, u, { body: m === 'GET' ? undefined : {} })).status, 401, `${m} ${u}`);
  }
  const page = await call('GET', '/admin');
  assert.equal(page.status, 200);
  assert.match(page.res.headers['content-security-policy'] as string, /script-src 'self'/);
  assert.doesNotMatch(page.res.body, /<script(?![^>]*\bsrc=)|<style|\son[a-z]+=|\sstyle=/, 'pas de script ni de style inline');
  assert.equal((await call('GET', '/admin/admin.js')).status, 200);
  assert.equal((await call('GET', '/admin/admin.css')).status, 200);
});

test('admin : tableau de bord, comptes, suspension, audit', async () => {
  const { call, registerUser } = setup();
  const alice = await registerUser('alice');
  await registerUser('bruno');
  const dash = await call('GET', '/api/admin/dashboard', { admin: true });
  assert.equal(dash.status, 200);
  assert.equal(dash.json.users, 2);
  assert.equal(dash.json.signupsPerDay.length, 30);
  assert.equal(dash.json.signupsPerDay.at(-1).n, 2);
  assert.ok(dash.json.currentGameweek);

  // Activité : alice utilise l'appli → active
  await call('GET', '/api/me', { token: alice.token });
  assert.equal((await call('GET', '/api/admin/dashboard', { admin: true })).json.activeManagers7d, 1);

  const list = await call('GET', '/api/admin/accounts?q=ali&sort=username&dir=asc', { admin: true });
  assert.equal(list.json.total, 1);
  assert.equal(list.json.rows[0].username, 'alice');

  // Suspension : connexion et API bloquées avec un message clair
  const sus = await call('POST', `/api/admin/users/${alice.user.id}/suspend`, { admin: true, body: { suspended: true, reason: 'insultes' } });
  assert.equal(sus.status, 200);
  const login = await call('POST', '/api/auth/login', { body: { username: 'alice', password: 'motdepasse' } });
  assert.equal(login.status, 403);
  assert.match(login.json.error, /suspendu.*insultes/);
  const me = await call('GET', '/api/me', { token: alice.token });
  assert.equal(me.status, 403);
  assert.match(me.json.error, /suspendu/);
  assert.equal((await call('GET', '/api/admin/accounts?filter=suspended', { admin: true })).json.total, 1);
  // Mauvais mot de passe : toujours le message générique (on ne révèle pas la suspension)
  assert.equal((await call('POST', '/api/auth/login', { body: { username: 'alice', password: 'mauvais!!' } })).status, 401);

  await call('POST', `/api/admin/users/${alice.user.id}/suspend`, { admin: true, body: { suspended: false } });
  assert.equal((await call('POST', '/api/auth/login', { body: { username: 'alice', password: 'motdepasse' } })).status, 200);
  assert.equal((await call('GET', '/api/me', { token: alice.token })).status, 200);

  // Journal d'audit : suspension + réactivation + reset mot de passe (sans le mot de passe)
  await call('POST', `/api/admin/users/${alice.user.id}/reset-password`, { admin: true });
  const log = await call('GET', '/api/admin/audit', { admin: true });
  assert.equal(log.status, 200);
  const actions = log.json.rows.map((r: { action: string }) => r.action);
  assert.equal(actions.filter((a: string) => a === 'Suspension / réactivation de compte').length, 2);
  assert.ok(actions.includes('Mot de passe provisoire'));
  assert.match(log.json.rows[0].target, /alice/);
  assert.doesNotMatch(JSON.stringify(log.json.rows), /temporaryPassword/);
  // Les lectures ne sont pas journalisées
  assert.ok(!actions.some((a: string) => /tableau/i.test(a)));
});

test('admin : maintenance (503) et annonce globale', async () => {
  const { call, registerUser } = setup();
  const alice = await registerUser('alice');
  const on = await call('PUT', '/api/admin/maintenance', { admin: true, body: { active: true, message: 'Mise à jour du serveur 🛠️' } });
  assert.equal(on.status, 200);
  const blocked = await call('GET', '/api/leagues', { token: alice.token });
  assert.equal(blocked.status, 503);
  assert.equal(blocked.json.error, 'Mise à jour du serveur 🛠️');
  assert.equal((await call('POST', '/api/auth/login', { body: { username: 'alice', password: 'motdepasse' } })).status, 503);
  // Exceptions : santé, annonce, admin, site
  assert.equal((await call('GET', '/api/health')).status, 200);
  const ann = await call('GET', '/api/announcement');
  assert.equal(ann.status, 200);
  assert.equal(ann.json.maintenance.message, 'Mise à jour du serveur 🛠️');
  assert.equal((await call('GET', '/api/admin/dashboard', { admin: true })).status, 200);
  assert.equal((await call('GET', '/admin')).status, 200);
  assert.equal((await call('GET', '/cgu')).status, 200);
  await call('PUT', '/api/admin/maintenance', { admin: true, body: { active: false } });
  assert.equal((await call('GET', '/api/leagues', { token: alice.token })).status, 200);
  assert.equal((await call('GET', '/api/announcement')).json.maintenance, null);

  // Annonce : publiée, lue publiquement, expirée, retirée
  assert.equal((await call('PUT', '/api/admin/announcement', { admin: true, body: { message: 'x' } })).status, 400);
  await call('PUT', '/api/admin/announcement', { admin: true, body: { message: 'Soirée finale samedi !', level: 'alerte' } });
  const pub = (await call('GET', '/api/announcement')).json;
  assert.equal(pub.announcement.message, 'Soirée finale samedi !');
  assert.equal(pub.announcement.level, 'alerte');
  await call('PUT', '/api/admin/announcement', { admin: true, body: { message: 'Périmée', endsAt: new Date(Date.now() - 1000).toISOString() } });
  assert.equal((await call('GET', '/api/announcement')).json.announcement, null);
  await call('PUT', '/api/admin/announcement', { admin: true, body: { message: 'Encore là' } });
  assert.equal((await call('DELETE', '/api/admin/announcement', { admin: true })).status, 200);
  assert.equal((await call('GET', '/api/announcement')).json.announcement, null);

  const actions = (await call('GET', '/api/admin/audit', { admin: true })).json.rows.map((r: { action: string }) => r.action);
  assert.equal(actions.filter((a: string) => a === 'Mode maintenance').length, 2);
  assert.ok(actions.includes('Annonce publiée') && actions.includes('Annonce retirée'));
});

test('admin : fiche ligue, présidence, exclusion pendant le mercato', async () => {
  const { db, call, registerUser } = setup();
  const a = await registerUser('alice');
  const b = await registerUser('bruno');
  const league = (await call('POST', '/api/leagues', { token: a.token, body: { name: 'Ligue du comptoir', teamName: 'Les A' } })).json;
  await call('POST', '/api/leagues/join', { token: b.token, body: { code: league.invite_code, teamName: 'Les B' } });
  const p = all<{ id: number; price: number }>(db, 'SELECT id, price FROM real_players ORDER BY id LIMIT 1')[0];
  await call('POST', `/api/leagues/${league.id}/bids`, { token: b.token, body: { playerId: p.id, amount: p.price } });
  await call('POST', `/api/leagues/${league.id}/mercato/resolve`, { token: a.token });
  assert.equal(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_rosters WHERE league_id = ?', [league.id])!.n, 1);

  const detail = (await call('GET', `/api/admin/leagues/${league.id}`, { admin: true })).json;
  assert.equal(detail.members.length, 2);
  const memberA = detail.members.find((m: { team_name: string }) => m.team_name === 'Les A');
  const memberB = detail.members.find((m: { team_name: string }) => m.team_name === 'Les B');
  assert.equal(memberA.is_owner, 1);

  assert.equal((await call('PATCH', `/api/admin/leagues/${league.id}`, { admin: true, body: { name: 'Nouveau nom' } })).json.name, 'Nouveau nom');
  // Le président ne peut pas être exclu
  assert.equal((await call('DELETE', `/api/admin/leagues/${league.id}/members/${memberA.id}`, { admin: true })).status, 400);
  // Transfert puis exclusion de l'ancien président… non : on exclut Bruno, ses joueurs redeviennent libres
  const ex = await call('DELETE', `/api/admin/leagues/${league.id}/members/${memberB.id}`, { admin: true });
  assert.equal(ex.status, 200);
  assert.equal(ex.json.freedPlayers, 1);
  assert.equal(get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM league_rosters WHERE league_id = ?', [league.id])!.n, 0);
  // Présidence : vers un membre d'une autre ligue → refusé
  assert.equal((await call('POST', `/api/admin/leagues/${league.id}/owner`, { admin: true, body: { memberId: memberB.id } })).status, 404);
  // Saison démarrée : exclusion refusée
  await call('POST', '/api/leagues/join', { token: b.token, body: { code: league.invite_code, teamName: 'Les B bis' } });
  const d2 = (await call('GET', `/api/admin/leagues/${league.id}`, { admin: true })).json;
  const bis = d2.members.find((m: { team_name: string }) => m.team_name === 'Les B bis');
  assert.equal((await call('POST', `/api/admin/leagues/${league.id}/owner`, { admin: true, body: { memberId: bis.id } })).json.owner_id, b.user.id);
  db.prepare("UPDATE leagues SET status = 'season' WHERE id = ?").run(league.id);
  const refused = await call('DELETE', `/api/admin/leagues/${league.id}/members/${memberA.id}`, { admin: true });
  assert.equal(refused.status, 400);
  assert.match(refused.json.error, /mercato/);
});

test('admin : joueurs, aperçu CSV, stats manuelles, journées', async () => {
  const { db, call } = setup();
  const created = await call('POST', '/api/admin/players', {
    admin: true, body: { first_name: 'Jean', last_name: 'Testeur', club: 'Toulouse', position: 'DM', price: 30 },
  });
  assert.equal(created.status, 200);
  assert.equal((await call('POST', '/api/admin/players', { admin: true, body: { first_name: 'Jean', last_name: 'Testeur', club: 'Toulouse', position: 'DM', price: 30 } })).status, 400);
  assert.equal((await call('POST', '/api/admin/players', { admin: true, body: { first_name: 'X', last_name: 'Y', club: 'Z', position: 'GK', price: 3 } })).status, 400);
  const upd = await call('PATCH', `/api/admin/players/${created.json.id}`, { admin: true, body: { price: 42, club: 'Pau', unavailable: true } });
  assert.equal(upd.json.price, 42);
  assert.equal(upd.json.unavailable, 1);
  const search = await call('GET', '/api/admin/players?q=Testeur&status=unavailable', { admin: true });
  assert.equal(search.json.total, 1);
  assert.equal(search.json.rows[0].club, 'Pau');

  const preview = await call('POST', '/api/admin/import/preview', {
    admin: true,
    body: { kind: 'players', csv: 'prenom;nom;club;poste;prix\nJean;Testeur;Pau;DM;35\nPaul;Neuf;Lyon;AIL;12\n;Sans;Lyon;AIL;12\nMarc;Poste;Lyon;Gardien;5' },
  });
  assert.equal(preview.json.total, 4);
  assert.equal(preview.json.valid, 2);
  assert.equal(preview.json.rows[0].action, 'mise à jour');
  assert.equal(preview.json.rows[1].action, 'création');
  assert.match(preview.json.rows[3].error, /Poste inconnu/);
  assert.equal(get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM real_players WHERE last_name = 'Neuf'")!.n, 0, "l'aperçu n'écrit rien");
  const statsPreview = await call('POST', '/api/admin/import/preview', {
    admin: true,
    body: { kind: 'stats', csv: 'journee;prenom;nom;club;minutes;note\n1;Jean;Testeur;Pau;80;7\n99;Jean;Testeur;Pau;80;7\n1;Inconnu;X;Pau;80;7\n1;Jean;Testeur;Pau;80;12' },
  });
  assert.deepEqual(statsPreview.json.rows.map((r: { ok: boolean }) => r.ok), [true, false, false, false]);

  // Stats manuelles
  const saved = await call('PUT', '/api/admin/stats', {
    admin: true, body: { playerId: created.json.id, gameweek: 1, played: true, minutes: 70, rating: 7.5, tries: 1, conversions: 2, penalties: 1, drop_goals: 0 },
  });
  assert.equal(saved.status, 200);
  assert.equal(saved.json.rating, 7.5);
  assert.equal((await call('PUT', '/api/admin/stats', { admin: true, body: { playerId: created.json.id, gameweek: 1, rating: 11 } })).status, 400);
  const notPlayed = await call('PUT', '/api/admin/stats', { admin: true, body: { playerId: created.json.id, gameweek: 1, played: false, rating: 6, tries: 2 } });
  assert.equal(notPlayed.json.minutes, 0);
  assert.equal(notPlayed.json.tries, 0);
  const gwStats = await call('GET', '/api/admin/stats?gameweek=1&q=Testeur', { admin: true });
  assert.equal(gwStats.json[0].has_stats, 1);
  assert.equal((await call('DELETE', `/api/admin/stats/${created.json.id}/1`, { admin: true })).status, 200);
  assert.equal((await call('DELETE', `/api/admin/stats/${created.json.id}/1`, { admin: true })).status, 404);

  // Journées : création via la route PUT existante
  const gws = (await call('GET', '/api/admin/gameweeks', { admin: true })).json;
  const next = gws.at(-1).number + 1;
  const put = await call('PUT', `/api/admin/gameweeks/${next}`, { admin: true, body: { firstKickoff: '2027-06-01T15:00:00.000Z', label: 'Finale' } });
  assert.equal(put.json.label, 'Finale');
  assert.equal((await call('GET', '/api/admin/gameweeks', { admin: true })).json.length, gws.length + 1);
  const actions = (await call('GET', '/api/admin/audit', { admin: true })).json.rows.map((r: { action: string }) => r.action);
  for (const a of ['Joueur ajouté', 'Joueur modifié', 'Stats saisies à la main', 'Stats effacées', 'Journée créée / modifiée']) assert.ok(actions.includes(a), a);
});

test('admin : sauvegardes (création, liste, téléchargement, refus de ../) et santé', async () => {
  const { call } = setup();
  writeFileSync(join(backups, '..', 'secret.db'), 'NE PAS LIRE');
  const created = await call('POST', '/api/admin/backups', { admin: true });
  assert.equal(created.status, 200);
  assert.ok(existsSync(join(backups, created.json.name)));
  const list = (await call('GET', '/api/admin/backups', { admin: true })).json;
  assert.ok(list.files.some((f: { name: string }) => f.name === created.json.name));

  const dl = await call('GET', `/api/admin/backups/${created.json.name}`, { admin: true });
  assert.equal(dl.status, 200);
  assert.match(dl.res.headers['content-disposition'] as string, /attachment/);
  assert.equal(dl.res.rawPayload.subarray(0, 15).toString(), 'SQLite format 3');

  for (const bad of ['..%2Fsecret.db', '%2E%2E%2Fsecret.db', '..%5Csecret.db', '.hidden.db', 'x.txt', '%2Fetc%2Fpasswd']) {
    const r = await call('GET', `/api/admin/backups/${bad}`, { admin: true });
    assert.ok(r.status === 400 || r.status === 404, `${bad} → ${r.status}`);
    assert.doesNotMatch(r.res.body, /NE PAS LIRE/);
  }
  assert.equal((await call('GET', '/api/admin/backups/absente.db', { admin: true })).status, 404);

  const h = (await call('GET', '/api/admin/health', { admin: true })).json;
  assert.equal(h.node, process.version);
  assert.ok(h.requests > 0);
  assert.ok(h.dbSize > 0);
  assert.equal(h.backups, list.files.length);
  rmSync(join(backups, '..', 'secret.db'), { force: true });
});

test.after(() => rmSync(backups, { recursive: true, force: true }));
