// Accès réseau aux sources ouvertes : une requête à la fois, on attend ce que le site demande.
const USER_AGENT = 'MonBremus/1.1 (jeu de rugby auto-heberge)';
const WIKI_FR = 'https://fr.wikipedia.org/w/api.php';
const WIKI_EN = 'https://en.wikipedia.org/w/api.php';
const COMMONS = 'https://commons.wikimedia.org/w/api.php';
const SPORTS = 'https://www.thesportsdb.com/api/v1/json/123';
/** Championnat de France (Top 14) sur TheSportsDB. */
const LEAGUE_ID = 4430;

const GAP_MS: Record<string, number> = { 'www.thesportsdb.com': 2300, 'thumb.wikimedia.org': 700, 'upload.wikimedia.org': 1200 };
const lastCall = new Map<string, number>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Requête GET : respecte l'espacement par site, réessaie quand on lui demande d'attendre. null = page absente. */
export async function politeFetch(url: string, opts: { tries?: number; timeoutMs?: number } = {}): Promise<Response | null> {
  const host = new URL(url).host;
  const tries = opts.tries ?? 4;
  let error: unknown = null;
  for (let i = 0; i < tries; i++) {
    const wait = (lastCall.get(host) ?? 0) + (GAP_MS[host] ?? 800) - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall.set(host, Date.now());
    try {
      const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, 'Accept-Encoding': 'gzip' }, signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000) });
      if (res.status === 404) return null;
      if (res.ok) return res;
      error = new Error(`${host} : réponse ${res.status}`);
      if (res.status !== 429 && res.status < 500) break;
      const asked = Number(res.headers.get('retry-after')) || 0;
      await sleep(Math.min(120, Math.max(asked, 5 * (i + 1))) * 1000);
    } catch (e) {
      error = e;
      await sleep(3000 * (i + 1));
    }
  }
  throw error instanceof Error ? error : new Error(`${host} : injoignable`);
}

async function json<T>(url: string): Promise<T | null> {
  const res = await politeFetch(url);
  return res ? ((await res.json()) as T) : null;
}

const query = (base: string, params: Record<string, string>) => `${base}?${new URLSearchParams({ format: 'json', formatversion: '2', action: 'query', redirects: '1', ...params })}`;

interface WikiQuery {
  query?: {
    normalized?: { from: string; to: string }[];
    redirects?: { from: string; to: string }[];
    pages?: {
      title: string;
      missing?: boolean;
      pageimage?: string;
      thumbnail?: { source: string };
      revisions?: { slots?: { main?: { content?: string } } }[];
      imageinfo?: { descriptionurl?: string; extmetadata?: Record<string, { value: string }> }[];
    }[];
  };
}

/** Titre demandé → titre réel (après normalisation et redirections). */
function resolver(q: NonNullable<WikiQuery['query']>) {
  const next = new Map<string, string>([...(q.normalized ?? []), ...(q.redirects ?? [])].map((r) => [r.from, r.to]));
  return (title: string) => {
    let t = title;
    for (let i = 0; i < 5 && next.has(t); i++) t = next.get(t)!;
    return t;
  };
}

/** Texte source de plusieurs pages en une seule requête. */
export async function wikiPages(titles: string[], lang: 'fr' | 'en' = 'fr'): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < titles.length; i += 8) {
    const batch = titles.slice(i, i + 8);
    const data = await json<WikiQuery>(query(lang === 'fr' ? WIKI_FR : WIKI_EN, { prop: 'revisions', rvprop: 'content', rvslots: 'main', titles: batch.join('|') }));
    if (!data?.query) continue;
    const resolve = resolver(data.query);
    const content = new Map((data.query.pages ?? []).map((p) => [p.title, p.revisions?.[0]?.slots?.main?.content ?? '']));
    for (const t of batch) {
      const text = content.get(resolve(t));
      if (text) out.set(t, text);
    }
  }
  return out;
}

export interface WikiPhoto {
  file: string;
  url: string;
  credit: string;
  source: string;
}

const text = (html: string | undefined) => (html ?? '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

/** Photo libre principale de chaque page (50 joueurs par requête), avec auteur et licence. */
export async function wikiPhotos(titles: string[]): Promise<Map<string, WikiPhoto>> {
  const out = new Map<string, WikiPhoto>();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const data = await json<WikiQuery>(query(WIKI_FR, { prop: 'pageimages', piprop: 'name|thumbnail', pithumbsize: '330', pilicense: 'free', pilimit: '50', titles: batch.join('|') }));
    if (!data?.query) continue;
    const resolve = resolver(data.query);
    const images = new Map((data.query.pages ?? []).filter((p) => p.pageimage && p.thumbnail).map((p) => [p.title, { file: p.pageimage!.replace(/_/g, ' '), url: p.thumbnail!.source }]));
    const files = [...new Set([...images.values()].map((x) => x.file))].filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
    if (!files.length) continue;
    const info = await json<WikiQuery>(query(COMMONS, { prop: 'imageinfo', iiprop: 'url|extmetadata', iiextmetadatafilter: 'Artist|LicenseShortName', titles: files.map((f) => `File:${f}`).join('|') }));
    const meta = new Map((info?.query?.pages ?? []).filter((p) => !p.missing && p.imageinfo?.[0]).map((p) => [p.title.replace(/^(File|Fichier):/, ''), p.imageinfo![0]]));
    for (const t of batch) {
      const img = images.get(resolve(t));
      const m = img && meta.get(img.file);
      // Pas sur Commons = licence non vérifiable : on ne prend pas.
      if (!img || !m) continue;
      const licence = text(m.extmetadata?.LicenseShortName?.value);
      if (!licence) continue;
      out.set(t, { ...img, credit: `${text(m.extmetadata?.Artist?.value) || 'Auteur inconnu'} — ${licence}, via Wikimedia Commons`, source: m.descriptionurl ?? '' });
    }
  }
  return out;
}

export interface SportsEvent {
  round: number;
  home: string;
  away: string;
  kickoff: string | null;
  status: string;
  postponed: boolean;
  homeScore: number | null;
  awayScore: number | null;
}

/** Matchs d'une journée : horaires (UTC), état et score. */
export async function sportsRound(season: string, round: number): Promise<SportsEvent[]> {
  const data = await json<{ events: Record<string, string | null>[] | null }>(`${SPORTS}/eventsround.php?id=${LEAGUE_ID}&r=${round}&s=${encodeURIComponent(season)}`);
  const num = (v: string | null | undefined) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
  return (data?.events ?? []).map((e) => {
    const stamp = e.strTimestamp || (e.dateEvent && e.strTime ? `${e.dateEvent}T${e.strTime}` : null);
    const at = stamp ? new Date(/Z|[+-]\d\d:?\d\d$/.test(stamp) ? stamp : `${stamp}Z`) : null;
    return {
      round: Number(e.intRound ?? round),
      home: e.strHomeTeam ?? '',
      away: e.strAwayTeam ?? '',
      kickoff: at && !Number.isNaN(at.getTime()) ? at.toISOString() : null,
      status: e.strStatus ?? '',
      postponed: e.strPostponed === 'yes',
      homeScore: num(e.intHomeScore),
      awayScore: num(e.intAwayScore),
    };
  });
}
