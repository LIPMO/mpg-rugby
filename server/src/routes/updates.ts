// Mises à jour à distance de l'appli Android (protocole Expo Updates v1).
// GET /api/updates/manifest → dernière mise à jour publiée pour le runtime de l'appli
// GET /api/updates/assets   → fichiers de cette mise à jour (code JS compilé, images…)
//
// Publications : <dossier>/<runtimeVersion>/<nom>/ = sortie de `npx expo export --platform android`
// (metadata.json, _expo/static/js/android/*.hbc, assets/…) + expoConfig.json (`npx expo config --type public --json`).
// Dossiers lus : UPDATES_DIR (image Docker : /app/updates) puis <dossier des données>/updates.
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { config } from '../config.ts';
import type { RouteContext } from './context.ts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

const SAFE = /^[A-Za-z0-9._-]+$/;

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
  json: 'application/json',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  hbc: 'application/javascript',
  js: 'application/javascript',
};

export function updatesRoots(): string[] {
  const roots = [process.env.UPDATES_DIR, join(dirname(resolve(config.databasePath)), 'updates')];
  return roots.filter((r): r is string => !!r && existsSync(r));
}

interface Published {
  dir: string;
  runtime: string;
  name: string;
  createdAt: Date;
}

/** Dernière publication valide pour ce runtime (la plus récente, tous dossiers confondus). */
export function latestUpdate(runtime: string): Published | null {
  if (!SAFE.test(runtime)) return null;
  let best: Published | null = null;
  for (const root of updatesRoots()) {
    const rdir = join(root, runtime);
    if (!existsSync(rdir)) continue;
    for (const name of readdirSync(rdir)) {
      if (!SAFE.test(name)) continue;
      const meta = join(rdir, name, 'metadata.json');
      if (!existsSync(meta)) continue;
      const createdAt = statSync(meta).mtime;
      if (!best || createdAt > best.createdAt) best = { dir: join(rdir, name), runtime, name, createdAt };
    }
  }
  return best;
}

const gzCache = new Map<string, { mtime: number; buf: Buffer }>();

function gzipped(path: string, raw: Buffer): Buffer {
  const mtime = statSync(path).mtimeMs;
  const hit = gzCache.get(path);
  if (hit && hit.mtime === mtime) return hit.buf;
  const buf = gzipSync(raw);
  if (gzCache.size > 200) gzCache.clear();
  gzCache.set(path, { mtime, buf });
  return buf;
}

const fileCache = new Map<string, { mtime: number; sha256: string; md5: string }>();

function hashes(path: string) {
  const mtime = statSync(path).mtimeMs;
  const hit = fileCache.get(path);
  if (hit && hit.mtime === mtime) return hit;
  const buf = readFileSync(path);
  const value = {
    mtime,
    sha256: createHash('sha256').update(buf).digest('base64url'),
    md5: createHash('md5').update(buf).digest('hex'),
  };
  fileCache.set(path, value);
  return value;
}

/** UUID stable tiré du contenu : même code publié = même identifiant (pas de téléchargement inutile). */
function uuidFrom(hex: string) {
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((parseInt(hex[16], 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function baseUrl(req: FastifyRequest) {
  return `${req.protocol}://${req.host}`;
}

export function buildManifest(u: Published, base: string) {
  const metadata = JSON.parse(readFileSync(join(u.dir, 'metadata.json'), 'utf8'));
  const android = metadata?.fileMetadata?.android;
  if (!android?.bundle) throw new Error('metadata.json sans bundle Android');
  const assetUrl = (path: string, type: string) =>
    `${base}/api/updates/assets?runtime=${encodeURIComponent(u.runtime)}&update=${encodeURIComponent(u.name)}&file=${encodeURIComponent(path)}&type=${encodeURIComponent(type)}`;

  const bundlePath = join(u.dir, android.bundle);
  const bh = hashes(bundlePath);
  const assets = (android.assets as { path: string; ext: string }[]).map((a) => {
    const h = hashes(join(u.dir, a.path));
    const type = MIME[a.ext?.toLowerCase()] ?? 'application/octet-stream';
    return { hash: h.sha256, key: h.md5, contentType: type, fileExtension: `.${a.ext}`, url: assetUrl(a.path, type) };
  });

  const configPath = join(u.dir, 'expoConfig.json');
  const expoClient = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : undefined;
  const id = uuidFrom(createHash('sha256').update(readFileSync(join(u.dir, 'metadata.json'))).update(bh.sha256).digest('hex'));

  return {
    id,
    createdAt: u.createdAt.toISOString(),
    runtimeVersion: u.runtime,
    launchAsset: {
      hash: bh.sha256,
      key: bh.md5,
      contentType: 'application/javascript',
      url: assetUrl(android.bundle, 'application/javascript'),
    },
    assets,
    metadata: {},
    extra: expoClient ? { expoClient } : {},
  };
}

function multipart(reply: FastifyReply, parts: { name: string; body: unknown }[]) {
  const boundary = `bremus-${randomBytes(12).toString('hex')}`;
  const body =
    parts
      .map(
        (p) =>
          `--${boundary}\r\ncontent-disposition: form-data; name="${p.name}"\r\ncontent-type: application/json; charset=utf-8\r\n\r\n${JSON.stringify(p.body)}\r\n`,
      )
      .join('') + `--${boundary}--\r\n`;
  return reply.header('content-type', `multipart/mixed; boundary=${boundary}`).send(body);
}

export function register(app: FastifyInstance, ctx: RouteContext) {
  app.get('/api/updates/manifest', async (req, reply) => {
    ctx.rateLimit(req, 'ota-manifest', 120, 60_000);
    const h = req.headers;
    const q = req.query as Record<string, string | undefined>;
    const protocol = Number(h['expo-protocol-version'] ?? 1);
    const platform = String(h['expo-platform'] ?? q.platform ?? '');
    const runtime = String(h['expo-runtime-version'] ?? q['runtime-version'] ?? '');
    reply.header('expo-protocol-version', protocol === 0 ? 0 : 1).header('expo-sfv-version', 0).header('cache-control', 'private, max-age=0');

    if (platform !== 'android') return reply.code(400).send({ error: 'Plateforme non prise en charge (android uniquement).' });
    if (!runtime) return reply.code(400).send({ error: 'En-tête expo-runtime-version manquant.' });

    const u = latestUpdate(runtime);
    if (!u) return reply.code(404).send({ error: `Aucune mise à jour pour la version ${runtime}.` });

    let manifest;
    try {
      manifest = buildManifest(u, baseUrl(req));
    } catch (e) {
      req.log.error(e);
      return reply.code(500).send({ error: 'Mise à jour publiée invalide.' });
    }

    const accept = String(h.accept ?? 'multipart/mixed');
    const wantsMultipart = protocol >= 1 && (accept.includes('multipart/mixed') || accept.includes('*/*'));
    const upToDate = h['expo-current-update-id'] === manifest.id;

    if (wantsMultipart) {
      if (upToDate) return multipart(reply, [{ name: 'directive', body: { type: 'noUpdateAvailable' } }]);
      return multipart(reply, [
        { name: 'manifest', body: manifest },
        { name: 'extensions', body: { assetRequestHeaders: {} } },
      ]);
    }
    if (upToDate) return reply.code(204).send();
    return reply.header('content-type', 'application/expo+json').send(Buffer.from(JSON.stringify(manifest)));
  });

  app.get('/api/updates/assets', async (req, reply) => {
    const q = req.query as Record<string, string | undefined>;
    const { runtime = '', update = '', file = '' } = q;
    if (!SAFE.test(runtime) || !SAFE.test(update) || !file || file.includes('..') || file.startsWith('/')) {
      return reply.code(400).send({ error: 'Requête invalide.' });
    }
    for (const root of updatesRoots()) {
      const dir = resolve(root, runtime, update);
      const path = resolve(dir, file);
      if (!path.startsWith(dir + sep) || !existsSync(path) || !statSync(path).isFile()) continue;
      const ext = extname(path).slice(1).toLowerCase();
      const type = q.type && /^[\w.+-]+\/[\w.+-]+$/.test(q.type) ? q.type : (MIME[ext] ?? 'application/octet-stream');
      let buf: Buffer = readFileSync(path);
      reply.header('content-type', type).header('cache-control', 'public, max-age=31536000, immutable');
      if (String(req.headers['accept-encoding'] ?? '').includes('gzip') && buf.length > 1024) {
        buf = gzipped(path, buf);
        reply.header('content-encoding', 'gzip');
      }
      return reply.send(buf);
    }
    return reply.code(404).send({ error: 'Fichier introuvable.' });
  });
}
