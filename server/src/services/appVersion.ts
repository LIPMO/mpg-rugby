// Dernière version de l'APK publiée sur GitHub (Releases), pour le bandeau « nouvelle version » de l'app.
import { config } from '../config.ts';

interface Latest {
  version: string;
  apkUrl: string | null;
  releaseUrl: string;
  publishedAt: string;
}

let cache: { at: number; value: Latest | null } | null = null;

export async function latestAppVersion(): Promise<Latest | null> {
  if (!config.appRepo) return null;
  if (cache && Date.now() - cache.at < 60 * 60 * 1000) return cache.value;
  try {
    const res = await fetch(`https://api.github.com/repos/${config.appRepo}/releases/latest`, {
      headers: { accept: 'application/vnd.github+json', 'user-agent': 'mon-bremus-server' },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) throw new Error(`GitHub ${res.status}`);
    const r = (await res.json()) as { tag_name: string; html_url: string; published_at: string; assets: { name: string; browser_download_url: string }[] };
    const apk = r.assets.find((a) => a.name.endsWith('.apk'));
    cache = {
      at: Date.now(),
      value: { version: r.tag_name.replace(/^v/, ''), apkUrl: apk?.browser_download_url ?? null, releaseUrl: r.html_url, publishedAt: r.published_at },
    };
  } catch {
    // Pas de réseau ou pas encore de release : on réessaiera dans 10 minutes.
    cache = { at: Date.now() - 50 * 60 * 1000, value: cache?.value ?? null };
  }
  return cache.value;
}
