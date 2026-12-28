// Où trouver l'appli Android : dernier APK publié sur GitHub (Releases), et page Google Play si elle est en ligne.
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
  if (!config.appRepo) return null;
  if (cache && Date.now() - cache.at < HOUR) return cache.value;
  pending ??= fetchLatest().finally(() => {
    pending = null;
  });
  return pending;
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
  return { apk: official ? (cache?.value ?? null) : null, play: onPlay ? PLAY_PAGE : null };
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
