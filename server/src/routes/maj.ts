// Mises à jour du serveur depuis l'appli (mode développeur) ou la page admin.
// GET  /api/admin/maj → version du serveur, dernier commit sur GitHub, dernière APK publiée, demande en cours.
// POST /api/admin/maj → dépose une demande dans le dossier des données ; la tâche cron de l'hôte
//      (scripts/maj-auto.sh --si-demande, chaque minute) la voit, met à jour, et écrit le résultat.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { config } from '../config.ts';
import { latestAppVersion } from '../services/appVersion.ts';
import { ADMIN, journal } from '../services/journal.ts';
import type { RouteContext } from './context.ts';
import type { FastifyInstance } from 'fastify';

const dataDir = () => dirname(resolve(config.databasePath));
const DEMANDE = 'maj-demandee';
const RESULTAT = 'maj-dernier.txt';

interface Commit {
  sha: string;
  message: string;
  date: string;
  url: string;
}
let cache: { at: number; value: Commit | null } | null = null;

async function gh<T>(path: string): Promise<T> {
  const res = await fetch(`https://api.github.com/repos/${config.appRepo}${path}`, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'mon-bremus-server' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return (await res.json()) as T;
}

/** Dernier commit de la branche suivie par les mises à jour (MAJ_AUTO_BRANCHE, sinon branche par défaut). */
async function latestCommit(force: boolean): Promise<Commit | null> {
  if (!config.appRepo) return null;
  if (!force && cache && Date.now() - cache.at < 2 * 60 * 1000) return cache.value;
  try {
    const branche = process.env.MAJ_AUTO_BRANCHE || (await gh<{ default_branch: string }>('')).default_branch;
    const c = await gh<{ sha: string; html_url: string; commit: { message: string; committer: { date: string } } }>(
      `/commits/${encodeURIComponent(branche)}`,
    );
    cache = { at: Date.now(), value: { sha: c.sha, message: c.commit.message.split('\n')[0], date: c.commit.committer.date, url: c.html_url } };
  } catch {
    cache = { at: Date.now(), value: cache?.value ?? null };
  }
  return cache.value;
}

function lire(nom: string): string | null {
  const p = join(dataDir(), nom);
  try {
    return existsSync(p) ? readFileSync(p, 'utf8').trim() : null;
  } catch {
    return null;
  }
}

export function register(app: FastifyInstance, ctx: RouteContext) {
  app.get('/api/admin/maj', async (req) => {
    ctx.requireAdmin(req);
    const force = (req.query as { rafraichir?: string }).rafraichir === '1';
    const [github, appli] = await Promise.all([latestCommit(force), latestAppVersion()]);
    const commit = process.env.BREMUS_COMMIT || null;
    return {
      serveur: { version: process.env.BREMUS_VERSION ?? 'dev', commit },
      github,
      aJour: github && commit ? github.sha === commit : null,
      appli,
      demande: lire(DEMANDE),
      dernierResultat: lire(RESULTAT),
    };
  });

  app.post('/api/admin/maj', async (req) => {
    ctx.requireAdmin(req);
    ctx.rateLimit(req, 'maj', 6, 10 * 60 * 1000);
    const quand = new Date().toISOString();
    writeFileSync(join(dataDir(), DEMANDE), quand);
    journal(ctx.db, { type: 'maj', actor: ADMIN, action: 'Mise à jour demandée', ip: (req.headers['cf-connecting-ip'] as string | undefined) ?? req.ip });
    return { ok: true, demande: quand };
  });
}
