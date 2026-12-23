// Mises à jour du serveur : état par rapport à GitHub, demande déposée pour la tâche cron de l'hôte
// (scripts/maj-auto.sh --si-demande, chaque minute), résultat et journal écrits par ce script dans le dossier des données.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { config } from '../config.ts';
import type { Db } from '../db.ts';
import { latestAppVersion } from './appVersion.ts';
import { journal, type JournalActor } from './journal.ts';

const dataDir = () => dirname(resolve(config.databasePath));
const DEMANDE = 'maj-demandee';
const EN_COURS = 'maj-en-cours';
const RESULTAT = 'maj-dernier.txt';
const JOURNAL = 'maj-journal.txt';

export interface Commit {
  sha: string;
  message: string;
  date: string;
  url: string;
}
interface GhCommit {
  sha: string;
  html_url: string;
  commit: { message: string; committer: { date: string } };
}

const toCommit = (c: GhCommit): Commit => ({ sha: c.sha, message: c.commit.message.split('\n')[0], date: c.commit.committer.date, url: c.html_url });

async function gh<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.github.com/repos/${config.appRepo}${path}`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'mon-bremus-server' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return (await res.json()) as T;
}

let branchName: string | null = null;
/** Branche suivie par les mises à jour (MAJ_AUTO_BRANCHE, sinon branche par défaut du dépôt). */
async function branch(): Promise<string> {
  if (process.env.MAJ_AUTO_BRANCHE) return process.env.MAJ_AUTO_BRANCHE;
  branchName ??= (await gh<{ default_branch: string }>('')).default_branch;
  return branchName;
}

let cache: { at: number; value: Commit | null } | null = null;
async function latestCommit(force: boolean): Promise<Commit | null> {
  if (!config.appRepo) return null;
  if (!force && cache && Date.now() - cache.at < 2 * 60 * 1000) return cache.value;
  try {
    cache = { at: Date.now(), value: toCommit(await gh<GhCommit>(`/commits/${encodeURIComponent(await branch())}`)) };
  } catch {
    cache = { at: Date.now(), value: cache?.value ?? null };
  }
  return cache.value;
}

/** Derniers changements publiés sur GitHub. */
export async function recentCommits(limit: number): Promise<Commit[]> {
  if (!config.appRepo) return [];
  return (await gh<GhCommit[]>(`/commits?sha=${encodeURIComponent(await branch())}&per_page=${limit}`)).map(toCommit);
}

/** Changements publiés mais pas encore installés, du plus ancien au plus récent. */
export async function pendingCommits(installed: string): Promise<Commit[]> {
  const r = await gh<{ commits: GhCommit[] }>(`/compare/${encodeURIComponent(installed)}...${encodeURIComponent(await branch())}`);
  return r.commits.map(toCommit);
}

function lire(nom: string): string | null {
  const p = join(dataDir(), nom);
  try {
    return existsSync(p) ? readFileSync(p, 'utf8').trim() || null : null;
  } catch {
    return null;
  }
}

export const majLog = () => lire(JOURNAL);

/** Début de la mise à jour en train de s'installer (un témoin oublié par un arrêt brutal expire seul). */
function enCours(): string | null {
  const t = lire(EN_COURS);
  return t && Date.now() - new Date(t).getTime() < 30 * 60_000 ? t : null;
}

export async function majStatus(force = false) {
  const [github, appli] = await Promise.all([latestCommit(force), latestAppVersion()]);
  const commit = process.env.BREMUS_COMMIT || null;
  return {
    serveur: { version: process.env.BREMUS_VERSION ?? 'dev', commit },
    github,
    aJour: github && commit ? github.sha === commit : null,
    appli,
    demande: lire(DEMANDE) ?? enCours(),
    enCours: enCours() !== null,
    dernierResultat: lire(RESULTAT),
  };
}

export function requestMaj(db: Db, actor: JournalActor, ip: string | null) {
  const quand = new Date().toISOString();
  writeFileSync(join(dataDir(), DEMANDE), quand);
  journal(db, { type: 'maj', actor, action: 'Mise à jour demandée', ip });
  return { ok: true, demande: quand };
}
