// Photos des joueurs réels : stockage sur le serveur (dossier photos/ à côté de la base),
// téléversement depuis /admin, import par URL (CSV) et recherche de photos libres sur Wikimedia.
// Pas de bibliothèque d'images : on vérifie le format (octets magiques) et on limite la taille.
// Les photos venant de Wikimedia sont déjà réduites par Commons (vignette de 256 px).
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { config } from '../config.ts';
import { all, type Db, get, run } from '../db.ts';
import { badRequest, HttpError, notFound } from '../errors.ts';
import { audit } from './adminConsole.ts';
import { parseCsv } from './admin.ts';
import { plural } from '../text.ts';

/** Taille maximale d'une photo (octets). */
export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
/** User-Agent envoyé à Wikimedia et aux URL du CSV (générique, sans donnée personnelle). */
export const USER_AGENT = 'MonBremus/0.4 (jeu de rugby auto-heberge)';
/** Nom des fichiers enregistrés : <id joueur>-<aléatoire>.<ext>. */
export const PHOTO_FILE = /^\d{1,9}-[a-f0-9]{12}\.(jpg|png|webp)$/;

const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
type Ext = keyof typeof TYPES;

/** Dossier des photos : PHOTOS_DIR, sinon <dossier de la base>/photos (dans le volume de données). */
export function photosDir(): string {
  return resolve(process.env.PHOTOS_DIR ?? join(dirname(resolve(config.databasePath)), 'photos'));
}

/** Colonne SQL « photo » (chemin public ou NULL) pour une requête sur real_players aliasé `alias`. */
export function photoSql(alias = 'p') {
  return `photo_path(${alias}.photo_file, ${alias}.photo_source) AS photo`;
}

/** Photo entière, sans cadrage (écrans de l'admin). */
export function photoUrl(file: string | null | undefined): string | null {
  return file ? `/photos/${file}` : null;
}

/** id joueur → chemin de sa photo (pour les données déjà calculées : feuilles de match, équipe type…). */
export function photoMap(db: Db): Map<number, string> {
  return new Map(
    all<{ id: number; photo: string }>(db, `SELECT p.id, ${photoSql('p')} FROM real_players p WHERE p.photo_file IS NOT NULL`)
      .filter((p) => p.photo)
      .map((p) => [p.id, p.photo]),
  );
}

/** Complète les lignes d'une feuille de match : photo et club actuels de chaque joueur. */
export function withFaces(db: Db) {
  const known = new Map(
    all<{ id: number; club: string; photo: string | null }>(db, `SELECT p.id, p.club, ${photoSql('p')} FROM real_players p`).map((p) => [p.id, { club: p.club, photo: p.photo }]),
  );
  return <P extends { playerId: number | null }>(p: P): P & { club: string | null; photo: string | null } => ({ ...p, ...((p.playerId && known.get(p.playerId)) || { club: null, photo: null }) });
}

/** Format réel de l'image d'après ses premiers octets (jpeg, png ou webp), sinon null. */
export function detectImage(buf: Uint8Array): Ext | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => buf[i] === b)) return 'png';
  if (buf.length >= 12 && Buffer.from(buf.subarray(0, 4)).toString('latin1') === 'RIFF' && Buffer.from(buf.subarray(8, 12)).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

export function contentType(file: string): string {
  return TYPES[file.split('.').pop() as Ext] ?? 'application/octet-stream';
}

function cleanText(s: string | null | undefined, max = 300): string | null {
  const t = (s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, max) : null;
}

interface PlayerPhotoRow {
  id: number;
  first_name: string;
  last_name: string;
  photo_file: string | null;
  photo_credit: string | null;
  photo_source: string | null;
}

function loadPlayer(db: Db, playerId: number) {
  const p = get<PlayerPhotoRow>(db, 'SELECT id, first_name, last_name, photo_file, photo_credit, photo_source FROM real_players WHERE id = ?', [playerId]);
  if (!p) throw notFound('Joueur introuvable');
  return p;
}

function removeFile(file: string | null) {
  if (!file || !PHOTO_FILE.test(file)) return;
  try {
    unlinkSync(join(photosDir(), file));
  } catch {
    // déjà absent : rien à faire
  }
}

function describe(p: PlayerPhotoRow) {
  return {
    id: p.id,
    player: `${p.first_name} ${p.last_name}`,
    photo: photoUrl(p.photo_file),
    photo_credit: p.photo_credit,
    photo_source: p.photo_source,
  };
}

/** Enregistre une photo (octets déjà téléchargés/décodés) et remplace l'éventuelle ancienne. */
export function savePhoto(db: Db, playerId: number, data: Uint8Array, credit?: string | null, source?: string | null) {
  const p = loadPlayer(db, playerId);
  if (data.length === 0) throw badRequest('Fichier vide');
  if (data.length > MAX_PHOTO_BYTES) throw badRequest('Photo trop lourde (2 Mo maximum) : réduis-la avant de l’envoyer');
  const ext = detectImage(data);
  if (!ext) throw badRequest('Ce fichier n’est pas une image JPEG, PNG ou WebP');
  const dir = photosDir();
  mkdirSync(dir, { recursive: true });
  const file = `${playerId}-${randomBytes(6).toString('hex')}.${ext}`;
  writeFileSync(join(dir, file), data);
  run(db, 'UPDATE real_players SET photo_file = ?, photo_credit = ?, photo_source = ? WHERE id = ?', [
    file,
    cleanText(credit),
    cleanText(source, 500),
    playerId,
  ]);
  if (p.photo_file !== file) removeFile(p.photo_file);
  return describe(loadPlayer(db, playerId));
}

/** Photo envoyée depuis /admin en base64 (avec ou sans préfixe data:image/...;base64,). */
export function savePhotoBase64(db: Db, playerId: number, image: string, credit?: string | null) {
  const b64 = image.replace(/^data:[^,]{0,100},/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]+=*$/.test(b64)) throw badRequest('Image illisible (base64 attendu)');
  return savePhoto(db, playerId, Buffer.from(b64, 'base64'), credit, null);
}

export function setPhotoCredit(db: Db, playerId: number, credit: string | null) {
  const p = loadPlayer(db, playerId);
  if (!p.photo_file) throw badRequest('Ce joueur n’a pas encore de photo');
  run(db, 'UPDATE real_players SET photo_credit = ? WHERE id = ?', [cleanText(credit), playerId]);
  return describe(loadPlayer(db, playerId));
}

export function deletePhoto(db: Db, playerId: number) {
  const p = loadPlayer(db, playerId);
  run(db, 'UPDATE real_players SET photo_file = NULL, photo_credit = NULL, photo_source = NULL WHERE id = ?', [playerId]);
  removeFile(p.photo_file);
  return { ...describe(loadPlayer(db, playerId)), deleted: !!p.photo_file };
}

/** Fichier d'une photo à servir (nom vérifié : pas de ../ ni de nom exotique). */
export function readPhoto(file: string): Buffer {
  if (!PHOTO_FILE.test(file)) throw notFound('Photo introuvable');
  const full = join(photosDir(), file);
  if (!existsSync(full)) throw notFound('Photo introuvable');
  return readFileSync(full);
}

// ---------------------------------------------------------------- Téléchargement (CSV, Wikimedia)

/** Refuse les adresses locales évidentes (localhost, IP privées) : le serveur ne doit pas aller fouiller son propre réseau. */
function assertPublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw badRequest('Adresse de photo invalide');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw badRequest('Adresse de photo : http(s) uniquement');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const privateHost =
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^(0|10|127)\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host) ||
    /^\d+$/.test(host) ||
    host === '::1' ||
    host === '::' ||
    /^f[cd][0-9a-f]{2}:/.test(host) ||
    /^fe80:/.test(host) ||
    host.startsWith('::ffff:');
  if (privateHost) throw badRequest('Adresse de photo refusée (réseau local)');
  return url;
}

/** Lit au plus `max` octets d'une réponse (coupe au-delà). */
async function readLimited(res: Response, max: number): Promise<Uint8Array> {
  const len = Number(res.headers.get('content-length') ?? 0);
  if (len > max) throw badRequest('Photo trop lourde (2 Mo maximum)');
  if (!res.body) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw badRequest('Photo trop lourde (2 Mo maximum)');
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Télécharge une image (redirections suivies à la main, chaque adresse vérifiée). */
export async function downloadImage(rawUrl: string): Promise<Uint8Array> {
  let url = assertPublicUrl(rawUrl);
  for (let hop = 0; hop < 5; hop++) {
    let res: Response;
    try {
      res = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: 'image/jpeg,image/png,image/webp' }, redirect: 'manual', signal: AbortSignal.timeout(20_000) });
    } catch {
      throw new HttpError(502, `Téléchargement impossible (${url.hostname})`);
    }
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = assertPublicUrl(new URL(res.headers.get('location')!, url).toString());
      continue;
    }
    if (!res.ok) throw new HttpError(502, `Téléchargement refusé (${url.hostname} : erreur ${res.status})`);
    const data = await readLimited(res, MAX_PHOTO_BYTES);
    if (!detectImage(data)) throw badRequest('Le fichier téléchargé n’est pas une image JPEG, PNG ou WebP');
    return data;
  }
  throw new HttpError(502, 'Trop de redirections');
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { 'user-agent': USER_AGENT, accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

// ---------------------------------------------------------------- Import CSV : colonnes photo / credit_photo

/** Après l'import des joueurs : télécharge les photos des lignes qui ont une colonne « photo » (URL http(s)). */
export async function importPhotosFromCsv(db: Db, csv: string) {
  const rows = parseCsv(csv);
  const result = { saved: 0, unchanged: 0, errors: [] as string[] };
  for (const [i, r] of rows.entries()) {
    const url = (r.photo ?? '').trim();
    const credit = cleanText(r.credit_photo);
    if (!url && !credit) continue;
    const p = get<PlayerPhotoRow>(
      db,
      `SELECT id, first_name, last_name, photo_file, photo_credit, photo_source FROM real_players
        WHERE first_name = ? COLLATE NOCASE AND last_name = ? COLLATE NOCASE AND club = ? COLLATE NOCASE`,
      [r.prenom ?? '', r.nom ?? '', r.club ?? ''],
    );
    if (!p) continue; // ligne déjà signalée par l'import des joueurs
    try {
      if (!url) {
        if (p.photo_file && credit !== p.photo_credit) setPhotoCredit(db, p.id, credit);
        continue;
      }
      if (p.photo_file && p.photo_source === url) {
        if (credit && credit !== p.photo_credit) setPhotoCredit(db, p.id, credit);
        result.unchanged++;
        continue;
      }
      const data = await downloadImage(url);
      savePhoto(db, p.id, data, credit, url);
      result.saved++;
    } catch (e) {
      result.errors.push(`Ligne ${i + 2} : photo ignorée (${(e as Error).message})`);
    }
  }
  return result;
}

// ---------------------------------------------------------------- Recherche de photos libres (Wikidata + Commons)

const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const COMMONS_API = 'https://commons.wikimedia.org/w/api.php';
const HUMAN = 'Q5';
const RUGBY_UNION_PLAYER = 'Q14089670';
const RUGBY_UNION = 'Q5849';

const fold = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

interface Claim {
  rank?: string;
  mainsnak?: { datavalue?: { value?: unknown } };
}
type Claims = Record<string, Claim[] | undefined>;

function claimIds(claims: Claims, prop: string): string[] {
  return (claims[prop] ?? [])
    .filter((c) => c.rank !== 'deprecated')
    .map((c) => (c.mainsnak?.datavalue?.value as { id?: string } | undefined)?.id)
    .filter((v): v is string => !!v);
}

function claimImage(claims: Claims): string | null {
  const list = (claims.P18 ?? []).filter((c) => c.rank !== 'deprecated');
  const best = list.find((c) => c.rank === 'preferred') ?? list[0];
  const v = best?.mainsnak?.datavalue?.value;
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

function stripHtml(html: string | undefined): string {
  return (html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

type Lookup = { kind: 'found'; file: string } | { kind: 'none' } | { kind: 'ambiguous'; count: number };

/** Cherche sur Wikidata UN humain joueur de rugby à XV portant exactement ce nom, et son image (P18). */
export async function lookupWikidata(fullName: string): Promise<Lookup> {
  const search = await getJson<{ search?: { id: string; label?: string; match?: { text?: string } }[] }>(
    `${WIKIDATA_API}?${new URLSearchParams({ action: 'wbsearchentities', search: fullName, language: 'fr', uselang: 'fr', type: 'item', limit: '10', format: 'json' })}`,
  );
  const target = fold(fullName);
  const ids = (search.search ?? []).filter((s) => fold(s.label ?? '') === target || fold(s.match?.text ?? '') === target).map((s) => s.id);
  if (!ids.length) return { kind: 'none' };
  const entities = await getJson<{ entities?: Record<string, { claims?: Claims }> }>(
    `${WIKIDATA_API}?${new URLSearchParams({ action: 'wbgetentities', ids: ids.join('|'), props: 'claims', format: 'json' })}`,
  );
  const rugbymen = Object.values(entities.entities ?? {}).filter((e) => {
    const c = e.claims ?? {};
    return claimIds(c, 'P31').includes(HUMAN) && (claimIds(c, 'P106').includes(RUGBY_UNION_PLAYER) || claimIds(c, 'P641').includes(RUGBY_UNION));
  });
  if (rugbymen.length > 1) return { kind: 'ambiguous', count: rugbymen.length };
  const file = rugbymen[0] ? claimImage(rugbymen[0].claims ?? {}) : null;
  return file ? { kind: 'found', file } : { kind: 'none' };
}

/** Auteur, licence et page d'un fichier de Commons. */
export async function commonsInfo(file: string) {
  const data = await getJson<{
    query?: { pages?: Record<string, { imageinfo?: { descriptionurl?: string; extmetadata?: Record<string, { value?: string }> }[] }> };
  }>(`${COMMONS_API}?${new URLSearchParams({ action: 'query', titles: `File:${file}`, prop: 'imageinfo', iiprop: 'extmetadata|url', format: 'json' })}`);
  const info = Object.values(data.query?.pages ?? {})[0]?.imageinfo?.[0];
  const meta = info?.extmetadata ?? {};
  const artist = stripHtml(meta.Artist?.value).slice(0, 120) || 'auteur inconnu';
  const license = stripHtml(meta.LicenseShortName?.value).slice(0, 60) || 'licence libre';
  const source = info?.descriptionurl ?? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, '_'))}`;
  return { credit: `Photo : ${artist} — ${license}, Wikimedia Commons`, source };
}

let wikimediaRunning = false;

/**
 * Cherche des photos libres pour les joueurs actifs SANS photo, par lots (curseur afterId) :
 * un joueur à la fois, avec une petite pause entre deux joueurs pour ménager Wikimedia.
 */
export async function findWikimediaPhotos(db: Db, opts: { afterId?: number; limit?: number; ip?: string | null } = {}) {
  if (wikimediaRunning) throw new HttpError(409, 'Une recherche Wikimedia est déjà en cours, patiente un peu');
  wikimediaRunning = true;
  const delay = Math.max(0, Number(process.env.WIKIMEDIA_DELAY_MS ?? 400) || 0);
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  const afterId = opts.afterId ?? 0;
  const summary = {
    checked: 0,
    found: [] as { id: number; player: string; credit: string }[],
    notFound: [] as string[],
    ambiguous: [] as string[],
    errors: [] as string[],
    nextAfterId: afterId,
    remaining: 0,
  };
  try {
    const players = all<{ id: number; first_name: string; last_name: string }>(
      db,
      'SELECT id, first_name, last_name FROM real_players WHERE active = 1 AND photo_file IS NULL AND id > ? ORDER BY id LIMIT ?',
      [afterId, limit],
    );
    for (const [i, p] of players.entries()) {
      if (i > 0 && delay) await new Promise((r) => setTimeout(r, delay));
      const name = `${p.first_name} ${p.last_name}`;
      summary.checked++;
      summary.nextAfterId = p.id;
      try {
        const hit = await lookupWikidata(name);
        if (hit.kind === 'none') summary.notFound.push(name);
        else if (hit.kind === 'ambiguous') summary.ambiguous.push(`${name} (${hit.count} joueurs)`);
        else {
          const info = await commonsInfo(hit.file);
          const data = await downloadImage(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(hit.file)}?width=256`);
          savePhoto(db, p.id, data, info.credit, info.source);
          summary.found.push({ id: p.id, player: name, credit: info.credit });
        }
      } catch (e) {
        summary.errors.push(`${name} : ${(e as Error).message}`);
      }
    }
    summary.remaining = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_players WHERE active = 1 AND photo_file IS NULL AND id > ?', [summary.nextAfterId])!.n;
  } finally {
    wikimediaRunning = false;
  }
  audit(
    db,
    'Recherche de photos Wikimedia',
    plural(summary.checked, 'joueur'),
    { trouvées: summary.found.length, introuvables: summary.notFound.length, ambiguës: summary.ambiguous.length, erreurs: summary.errors.length },
    opts.ip ?? null,
  );
  return summary;
}
