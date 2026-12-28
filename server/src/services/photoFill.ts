// Photos libres des joueurs : page Wikipédia du joueur d'abord (sûr et rapide), recherche par nom sinon.
// Un seul remplissage à la fois, lancé par la page admin ou par la mise à jour automatique du Top 14.
import { all, type Db, get, run } from '../db.ts';
import { HttpError } from '../errors.ts';
import { politeFetch, wikiPhotos } from '../top14/sources.ts';
import { ADMIN, journal, type JournalActor } from './journal.ts';
import { commonsInfo, downloadImage, lookupWikidata, savePhoto } from './photos.ts';
import { plural } from '../text.ts';

export const photosAutoEnabled = () => process.env.WIKIMEDIA_AUTO !== '0' && !process.env.NODE_TEST_CONTEXT;

const AUTO: JournalActor = { type: 'system', name: 'Photos auto' };
/** Une photo introuvable n'est recherchée à nouveau qu'après un mois. */
const RETRY_MS = 30 * 86_400_000;

type PhotoOutcome = 'found' | 'none' | 'ambiguous' | 'error';

interface Target {
  id: number;
  first_name: string;
  last_name: string;
  wiki_page: string | null;
}
type Result = { outcome: PhotoOutcome; detail?: string };

async function byName(db: Db, p: Target): Promise<Result> {
  const hit = await lookupWikidata(`${p.first_name} ${p.last_name}`);
  if (hit.kind === 'none') return { outcome: 'none' };
  if (hit.kind === 'ambiguous') return { outcome: 'ambiguous', detail: `${hit.count} homonymes` };
  const info = await commonsInfo(hit.file);
  const data = await downloadImage(`https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(hit.file)}?width=256`);
  savePhoto(db, p.id, data, info.credit, info.source);
  return { outcome: 'found', detail: info.credit };
}

async function byPage(db: Db, p: Target, photos: Awaited<ReturnType<typeof wikiPhotos>>): Promise<Result> {
  const ph = photos.get(p.wiki_page!);
  if (!ph) return { outcome: 'none' };
  const res = await politeFetch(ph.url);
  if (!res) return { outcome: 'none' };
  savePhoto(db, p.id, new Uint8Array(await res.arrayBuffer()), ph.credit, ph.source);
  return { outcome: 'found', detail: ph.credit };
}

const safe = async (job: () => Promise<Result>): Promise<Result> => {
  try {
    return await job();
  } catch (e) {
    return { outcome: 'error', detail: (e as Error).message };
  }
};

/** À l'ajout d'un joueur : recherche de sa photo en arrière-plan (sans bloquer la réponse). */
export function autoPhotoInBackground(db: Db, playerId: number) {
  if (!photosAutoEnabled() || fill.running) return false;
  const p = get<Target>(db, 'SELECT id, first_name, last_name, wiki_page FROM real_players WHERE id = ?', [playerId]);
  if (!p) return false;
  void safe(() => byName(db, p)).then((r) => {
    if (r.outcome === 'found') journal(db, { type: 'joueurs', actor: AUTO, action: 'Photo trouvée', target: `${p.first_name} ${p.last_name}`, details: r.detail });
  });
  return true;
}

const fill = {
  running: false,
  auto: false,
  cancel: false,
  total: 0,
  done: 0,
  found: 0,
  none: 0,
  ambiguous: 0,
  errors: 0,
  current: null as string | null,
  startedAt: null as string | null,
  finishedAt: null as string | null,
  log: [] as { player: string; outcome: PhotoOutcome; detail?: string }[],
};

export function photoFillStatus(db: Db) {
  const missing = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_players WHERE active = 1 AND photo_file IS NULL')!.n;
  const withPhoto = get<{ n: number }>(db, 'SELECT COUNT(*) AS n FROM real_players WHERE photo_file IS NOT NULL')!.n;
  const { log, ...rest } = fill;
  return { ...rest, missing, withPhoto, log: log.slice(-50).reverse() };
}

async function runFill(db: Db, players: Target[], auto: boolean) {
  Object.assign(fill, {
    running: true, auto, cancel: false, total: players.length, done: 0, found: 0, none: 0, ambiguous: 0, errors: 0,
    current: null, startedAt: new Date().toISOString(), finishedAt: null, log: [],
  });
  const delay = Math.max(0, Number(process.env.WIKIMEDIA_DELAY_MS ?? 400) || 0);
  try {
    const paged = players.filter((p) => p.wiki_page);
    // Une panne du site n'interrompt pas la recherche par nom des autres joueurs.
    const photos = await wikiPhotos([...new Set(paged.map((p) => p.wiki_page!))]).catch(() => null);
    for (const p of [...paged, ...players.filter((x) => !x.wiki_page)]) {
      if (fill.cancel) break;
      const name = `${p.first_name} ${p.last_name}`;
      fill.current = name;
      const still = get(db, 'SELECT 1 FROM real_players WHERE id = ? AND photo_file IS NULL', [p.id]);
      let r: Result = { outcome: 'found', detail: 'déjà présente' };
      if (still && p.wiki_page) r = photos ? await safe(() => byPage(db, p, photos)) : { outcome: 'error', detail: 'Wikipédia injoignable' };
      else if (still) {
        if (delay) await new Promise((ok) => setTimeout(ok, delay));
        r = await safe(() => byName(db, p));
      }
      if (r.outcome !== 'error') run(db, 'UPDATE real_players SET photo_checked_at = ? WHERE id = ?', [new Date().toISOString(), p.id]);
      fill.done++;
      fill[r.outcome === 'error' ? 'errors' : r.outcome]++;
      fill.log.push({ player: name, ...r });
      if (fill.log.length > 500) fill.log.shift();
    }
  } finally {
    fill.running = false;
    fill.current = null;
    fill.finishedAt = new Date().toISOString();
    if (!auto || fill.found) {
      journal(db, {
        type: 'joueurs', actor: auto ? AUTO : ADMIN, action: fill.cancel ? 'Remplissage des photos interrompu' : 'Remplissage des photos terminé', target: `${fill.done}/${plural(fill.total, 'joueur')}`,
        details: { trouvées: fill.found, introuvables: fill.none, ambiguës: fill.ambiguous, erreurs: fill.errors },
      });
    }
  }
}

export function startPhotoFill(db: Db) {
  if (fill.running) throw new HttpError(409, 'Le remplissage des photos est déjà en cours');
  const players = all<Target>(db, 'SELECT id, first_name, last_name, wiki_page FROM real_players WHERE active = 1 AND photo_file IS NULL ORDER BY COALESCE(skill, 0) DESC, id');
  void runFill(db, players, false);
  return photoFillStatus(db);
}

/** Passage automatique : joueurs du Top 14 sans photo, pas encore cherchés ce mois-ci. */
export async function autoPhotoFill(db: Db) {
  if (!photosAutoEnabled() || fill.running) return;
  const players = all<Target>(
    db,
    `SELECT id, first_name, last_name, wiki_page FROM real_players
      WHERE active = 1 AND photo_file IS NULL AND wiki_page IS NOT NULL AND (photo_checked_at IS NULL OR photo_checked_at < ?) ORDER BY skill DESC`,
    [new Date(Date.now() - RETRY_MS).toISOString()],
  );
  if (players.length) await runFill(db, players, true);
}

export function stopPhotoFill(db: Db) {
  if (fill.running) fill.cancel = true;
  return photoFillStatus(db);
}
