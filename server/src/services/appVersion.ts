// Où trouver l'appli Android : APK déposé sur ce serveur (data/apk), dernier APK publié sur GitHub (Releases),
// et page Google Play si elle est en ligne.
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { config } from '../config.ts';

interface Latest {
  version: string;
  apkUrl: string | null;
  /** Appli légère (le site en plein écran), si elle est jointe à la release. */
  twaUrl: string | null;
  releaseUrl: string;
  publishedAt: string;
}

const HOUR = 3_600_000;
const HEADERS = { 'user-agent': 'mon-bremus-server' };
const PLAY_PAGE = 'https://play.google.com/store/apps/details?id=com.lipmo.bremus';
/** Les applis publiées ne rejoignent que ce serveur : les autres instances n'ont pas à les proposer sur leur site. */
const official = config.publicUrl === 'https://bremus.online';

/** APK proposés par ce serveur : <dossier de la base>/apk/mon-bremus-1.1.0.apk, téléchargés sur /telecharger/. */
export const APK_FILE = /^mon-bremus-(\d+)\.(\d+)\.(\d+)\.apk$/;

export function apkDir(): string {
  return resolve(process.env.APK_DIR ?? join(dirname(resolve(config.databasePath)), 'apk'));
}

export function ensureApkDir(): string {
  const dir = apkDir();
  mkdirSync(dir, { recursive: true });
  return dir;
}

const rank = (version: string) => version.split('.').reduce((n, part) => n * 1000 + (Number.parseInt(part, 10) || 0), 0);

/** Le plus récent des APK déposés ici. */
function hosted(): { version: string; file: string; at: string } | null {
  let files: string[] = [];
  try {
    files = readdirSync(apkDir());
  } catch {
    return null;
  }
  const last = files
    .map((file) => ({ file, version: file.match(APK_FILE)?.slice(1, 4).join('.') }))
    .filter((f): f is { file: string; version: string } => !!f.version)
    .sort((a, b) => rank(b.version) - rank(a.version))[0];
  return last ? { ...last, at: statSync(join(apkDir(), last.file)).mtime.toISOString() } : null;
}

/** L'APK du serveur passe avant celui de GitHub, sauf si GitHub en a un plus récent. */
function newest(github: Latest | null): Latest | null {
  const own = hosted();
  if (!own || (github && rank(github.version) > rank(own.version))) return github;
  return {
    version: own.version,
    apkUrl: `${config.publicUrl}/telecharger/${own.file}`,
    twaUrl: github?.twaUrl ?? null,
    releaseUrl: `${config.publicUrl}/installer`,
    publishedAt: own.at,
  };
}

let cache: { at: number; value: Latest | null } | null = null;
let pending: Promise<Latest | null> | null = null;
let onPlay = false;

async function fetchLatest(): Promise<Latest | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${config.appRepo}/releases/latest`, {
      headers: { ...HEADERS, accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    const r = (await res.json()) as { tag_name: string; html_url: string; published_at: string; assets: { name: string; browser_download_url: string }[] };
    const file = (twa: boolean) => r.assets.find((a) => a.name.endsWith('.apk') && a.name.includes('-twa-') === twa)?.browser_download_url ?? null;
    cache = {
      at: Date.now(),
      value: { version: r.tag_name.replace(/^v/, ''), apkUrl: file(false), twaUrl: file(true), releaseUrl: r.html_url, publishedAt: r.published_at },
    };
  } catch {
    // Pas de réseau ou pas encore de release : on réessaiera dans 10 minutes.
    cache = { at: Date.now() - (HOUR * 5) / 6, value: cache?.value ?? null };
  }
  return cache.value;
}

export async function latestAppVersion(): Promise<Latest | null> {
  if (!config.appRepo) return newest(null);
  if (cache && Date.now() - cache.at < HOUR) return newest(cache.value);
  pending ??= fetchLatest().finally(() => {
    pending = null;
  });
  return newest(await pending);
}

async function checkPlay() {
  try {
    const res = await fetch(PLAY_PAGE, { headers: HEADERS, signal: AbortSignal.timeout(8000) });
    onPlay = res.ok;
    await res.body?.cancel();
  } catch {
    // Google injoignable : on garde la dernière réponse.
  }
}

/** Ce que le site peut proposer, sans attendre. */
export function publications(): { apk: Latest | null; play: string | null } {
  return { apk: newest(official ? (cache?.value ?? null) : null), play: onPlay ? PLAY_PAGE : null };
}

/** Garde ces liens à jour pour le site : au démarrage, puis toutes les heures. */
export function startPublications() {
  const refresh = () => {
    void latestAppVersion();
    if (official) void checkPlay();
  };
  refresh();
  setInterval(refresh, HOUR + 60_000).unref();
}
