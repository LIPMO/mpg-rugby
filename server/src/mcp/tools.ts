// Outils du MCP « Mon Brémus » : suivre le serveur et le mettre à jour depuis Claude.
// Volontairement absents : commandes libres sur la machine, suppression de comptes ou de ligues, lecture des messages privés.
import { statfsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { config } from '../config.ts';
import { all, type Db, get } from '../db.ts';
import { restartServer } from '../routes/adminplus.ts';
import { activeAnnouncement, audit, counters, createBackup, dashboard, getMaintenance, health, listBackups, setAnnouncement, setMaintenance } from '../services/adminConsole.ts';
import { serverStats } from '../services/adminPlus.ts';
import { JOURNAL_TYPES, type JournalActor, listJournal } from '../services/journal.ts';
import { majLog, majStatus, pendingCommits, recentCommits, requestMaj } from '../services/maj.ts';
import { listReports } from '../services/moderation.ts';
import { saveSheet } from '../services/realStats.ts';
import { currentRound, top14Overview, top14Round } from '../services/top14.ts';
import { sheetSchema } from '../routes/top14.ts';
import { syncAll, syncStatus, top14Enabled } from '../top14/sync.ts';
import { plural } from '../text.ts';

export interface ToolContext {
  app: FastifyInstance;
  db: Db;
  /** Nom de l'assistant connecté (journal). */
  client: string;
  ip: string | null;
  limit: (key: string, max: number, windowMs: number) => void;
}

interface Tool<S extends z.ZodObject = z.ZodObject> {
  title: string;
  description: string;
  input: S;
  /** Lecture seule, action sans risque, ou action qui coupe le jeu un instant. */
  kind: 'lecture' | 'action' | 'coupure';
  run: (args: z.infer<S>, ctx: ToolContext) => unknown;
}
const tool = <S extends z.ZodObject>(t: Tool<S>) => t as unknown as Tool;
const none = z.object({});

const MIN = 60_000;
const DAY = 86_400_000;
const mo = (n: number) => `${Math.round(n / 1024 / 1024)} Mo`;
const actor = (c: ToolContext): JournalActor => ({ type: 'admin', name: `Claude (${c.client})` });
const log = (c: ToolContext, action: string, details?: unknown) => audit(c.db, `${action} (via Claude)`, null, details ?? null, c.ip);

function disk() {
  try {
    const s = statfsSync(dirname(resolve(config.databasePath)));
    const [free, total] = [s.bavail * s.bsize, s.blocks * s.bsize];
    return { libre: `${(free / 1024 ** 3).toFixed(1)} Go`, total: `${(total / 1024 ** 3).toFixed(1)} Go`, pourcentLibre: Math.round((100 * free) / total) };
  } catch {
    return null;
  }
}

async function alerts(db: Db): Promise<string[]> {
  const out: string[] = [];
  const maj = await majStatus();
  if (maj.dernierResultat?.includes('❌')) out.push(`La dernière mise à jour a échoué : ${maj.dernierResultat}`);
  if (maj.demande && !maj.enCours && Date.now() - new Date(maj.demande).getTime() > 5 * MIN) out.push('Une mise à jour demandée il y a plus de 5 minutes n’a pas été prise en charge : la tâche de mise à jour ne tourne pas (bash scripts/maj-auto.sh --installer).');
  if (maj.aJour === false) out.push(`Nouvelle version disponible : « ${maj.github?.message} »`);
  if (getMaintenance(db).active) out.push('Le mode maintenance est actif : l’appli est fermée aux joueurs.');
  if (counters.errors) out.push(`${plural(counters.errors, 'erreur interne', 'erreurs internes')} depuis le démarrage.`);
  const d = disk();
  if (d && d.pourcentLibre < 10) out.push(`Disque presque plein : ${d.libre} libres.`);
  const last = listBackups().files[0];
  if (!last) out.push('Aucune sauvegarde de la base pour l’instant.');
  else if (Date.now() - new Date(last.modified).getTime() > 14 * DAY) out.push(`Dernière sauvegarde ancienne : ${last.modified.slice(0, 10)}.`);
  const top14 = syncStatus(db);
  if (top14.enabled && top14.lastError && Date.now() - new Date(top14.lastError.at).getTime() < DAY) out.push(`Mise à jour du Top 14 : ${top14.lastError.message}`);
  const reports = get<{ n: number }>(db, "SELECT COUNT(*) AS n FROM chat_reports WHERE status = 'open'")!.n;
  if (reports) out.push(`${plural(reports, 'signalement')} à traiter.`);
  return out;
}

const version = async (force: boolean) => {
  const m = await majStatus(force);
  return {
    installee: { version: m.serveur.version, commit: m.serveur.commit?.slice(0, 7) ?? null },
    surGitHub: m.github ? { commit: m.github.sha.slice(0, 7), titre: m.github.message, date: m.github.date } : null,
    aJour: m.aJour,
    miseAJour: m.enCours ? 'installation en cours' : m.demande ? 'demandée, prise en charge dans la minute' : 'aucune en cours',
    demandeeLe: m.demande,
    dernierResultat: m.dernierResultat,
  };
};

export const TOOLS: Record<string, Tool> = {
  resume: tool({
    title: 'Résumé du serveur',
    description: 'À utiliser en premier : version, mise à jour disponible, santé, joueurs en ligne, ligues, prochaine journée et alertes, en un appel.',
    input: none,
    kind: 'lecture',
    run: async (_a, { db }) => {
      const [d, s] = [dashboard(db), serverStats(db)];
      return {
        version: await version(false),
        enLigne: s.online,
        comptes: s.accounts,
        actifs24h: s.active24h,
        ligues: d.leaguesByStatus,
        prochaineJournee: d.currentGameweek ? { nom: d.currentGameweek.label, coupDEnvoi: d.currentGameweek.first_kickoff } : null,
        joueursDuTop14: d.players,
        enMarcheDepuis: new Date(counters.startedAt).toISOString(),
        annonce: activeAnnouncement(db)?.message ?? null,
        alertes: await alerts(db),
      };
    },
  }),
  mise_a_jour: tool({
    title: 'État de la mise à jour',
    description: 'Version installée, dernière version sur GitHub, changements en attente, demande en cours, dernier résultat et fin du journal de mise à jour. À rappeler toutes les minutes après « lancer_mise_a_jour ».',
    input: none,
    kind: 'lecture',
    run: async () => {
      const v = await version(true);
      const installed = process.env.BREMUS_COMMIT;
      const waiting = v.aJour === false && installed ? await pendingCommits(installed).catch(() => null) : [];
      return { ...v, changementsEnAttente: waiting?.map((c) => `${c.sha.slice(0, 7)} ${c.message}`) ?? 'inconnus', journal: majLog()?.split('\n').slice(-25) ?? [] };
    },
  }),
  lancer_mise_a_jour: tool({
    title: 'Mettre à jour le jeu',
    description: 'Installe la dernière version publiée sur GitHub. Prise en charge en moins d’une minute, puis 2 à 6 minutes de construction ; le jeu coupe quelques secondes. La base est sauvegardée avant, et l’ancienne version revient toute seule si la nouvelle ne démarre pas.',
    input: z.object({ forcer: z.boolean().default(false).describe('Déposer la demande même si le serveur est déjà à jour') }),
    kind: 'coupure',
    run: async ({ forcer }, c) => {
      const v = await version(true);
      if (v.demandeeLe) return { lancee: false, raison: `Une mise à jour est déjà en route (${v.miseAJour})`, depuis: v.demandeeLe };
      if (v.aJour && !forcer) return { lancee: false, raison: 'Le serveur est déjà à jour', version: v.installee };
      c.limit('maj', 6, 10 * MIN);
      const r = requestMaj(c.db, actor(c), c.ip);
      return { lancee: true, demande: r.demande, de: v.installee, vers: v.surGitHub, suite: 'Appelle « mise_a_jour » dans une minute, puis jusqu’au résultat ✅ ou ❌.' };
    },
  }),
  nouveautes: tool({
    title: 'Derniers changements',
    description: 'Derniers changements publiés sur GitHub, du plus récent au plus ancien.',
    input: z.object({ nombre: z.number().int().min(1).max(30).default(10) }),
    kind: 'lecture',
    run: async ({ nombre }) => ({ changements: (await recentCommits(nombre)).map((c) => ({ commit: c.sha.slice(0, 7), titre: c.message, date: c.date })) }),
  }),
  sante: tool({
    title: 'Santé du serveur',
    description: 'Mémoire, disque, taille et intégrité de la base, erreurs, sauvegardes, temps de fonctionnement.',
    input: none,
    kind: 'lecture',
    run: (_a, { db }) => {
      const h = health(db, counters);
      return {
        version: h.version, node: h.node, enMarcheDepuisSecondes: h.uptimeSeconds,
        memoire: mo(h.memory.rss), disque: disk(), base: mo(h.dbSize),
        integriteDeLaBase: Object.values(get<Record<string, string>>(db, 'PRAGMA quick_check') ?? {})[0] ?? 'inconnue',
        requetes: h.requests, erreursInternes: h.serverErrors,
        sauvegardes: listBackups().files.slice(0, 5).map((f) => ({ nom: f.name, taille: mo(f.size), date: f.modified })),
        maintenance: h.maintenance.active,
      };
    },
  }),
  alertes: tool({
    title: 'Alertes',
    description: 'Tout ce qui demande une action : mise à jour en échec ou disponible, erreurs, disque, sauvegardes, signalements.',
    input: none,
    kind: 'lecture',
    run: async (_a, { db }) => ({ alertes: await alerts(db) }),
  }),
  joueurs_en_ligne: tool({
    title: 'Joueurs en ligne',
    description: 'Pseudos connectés en ce moment et vus ces dernières 24 heures.',
    input: none,
    kind: 'lecture',
    run: (_a, { db }) => {
      const rows = all<{ username: string; last_seen_at: string }>(db, 'SELECT username, last_seen_at FROM users WHERE last_seen_at > ? ORDER BY last_seen_at DESC LIMIT 100', [new Date(Date.now() - DAY).toISOString()]);
      const limit = new Date(Date.now() - 2 * MIN).toISOString();
      return { enLigne: rows.filter((r) => r.last_seen_at > limit).map((r) => r.username), vusDepuis24h: rows.map((r) => ({ pseudo: r.username, vu: r.last_seen_at })) };
    },
  }),
  ligues: tool({
    title: 'Ligues',
    description: 'Ligues du serveur : statut, nombre de managers, tour de mercato, matchs joués et restants.',
    input: none,
    kind: 'lecture',
    run: (_a, { db }) => ({
      ligues: all(
        db,
        `SELECT l.id, l.name AS nom, l.status AS statut, l.mercato_round AS tourDeMercato, l.created_at AS creee,
                (SELECT COUNT(*) FROM league_members m WHERE m.league_id = l.id) AS managers, l.max_members AS places,
                (SELECT COUNT(*) FROM league_fixtures f WHERE f.league_id = l.id AND f.status = 'played') AS matchsJoues,
                (SELECT COUNT(*) FROM league_fixtures f WHERE f.league_id = l.id AND f.status = 'scheduled') AS matchsRestants
           FROM leagues l ORDER BY l.id DESC LIMIT 100`,
      ),
    }),
  }),
  statistiques: tool({
    title: 'Statistiques',
    description: 'Comptes, activité, messages, enchères, inscriptions et connexions par jour sur 30 jours.',
    input: none,
    kind: 'lecture',
    run: (_a, { db }) => serverStats(db),
  }),
  journal: tool({
    title: 'Journal',
    description: 'Dernières actions enregistrées (comptes, ligues, mercato, admin, mises à jour…). Les adresses IP ne sont jamais affichées.',
    input: z.object({
      type: z.enum(Object.keys(JOURNAL_TYPES) as [string, ...string[]]).optional().describe('Filtrer par type'),
      recherche: z.string().trim().max(100).optional(),
      nombre: z.number().int().min(1).max(100).default(30),
    }),
    kind: 'lecture',
    run: ({ type, recherche, nombre }, { db }) => {
      const r = listJournal(db, { type, q: recherche || undefined, page: 1, pageSize: nombre });
      return { total: r.total, lignes: (r.rows as Record<string, unknown>[]).map((x) => ({ date: x.created_at, type: x.type, qui: x.actor_name, action: x.action, cible: x.target, details: x.details })) };
    },
  }),
  signalements: tool({
    title: 'Signalements',
    description: 'Messages du chat signalés par les joueurs et pas encore traités. Ils se traitent dans /admin ou depuis l’appli (modérateurs).',
    input: none,
    kind: 'lecture',
    run: (_a, { db }) => ({
      signalements: (listReports(db, 'open', 50).reports as Record<string, unknown>[]).map((r) => ({ id: r.id, message: r.messageText, motif: r.reason, auteur: r.author, signalePar: r.reporter, date: r.createdAt })),
    }),
  }),
  top14: tool({
    title: 'Le vrai Top 14',
    description: 'Matchs et scores d’une journée réelle (la journée en cours par défaut), classement du championnat, état de la mise à jour automatique (effectifs, scores, photos). Donne les identifiants des matchs pour « feuille_de_match ».',
    input: z.object({ journee: z.number().int().min(1).max(26).optional() }),
    kind: 'lecture',
    run: ({ journee }, { db }) => {
      const s = syncStatus(db);
      const o = top14Overview(db);
      if (!o.available) return { disponible: false, joueurs: s.players };
      const r = top14Round(db, journee ?? currentRound(db));
      return {
        saison: o.season,
        journee: { numero: r.number, debut: r.kickoff, matchsJoues: `${r.finished}/${r.total}`, duelsCalcules: r.closed },
        matchs: r.matches.map((m) => ({ id: m.id, match: `${m.home.club} – ${m.away.club}`, coupDEnvoi: m.kickoff, statut: m.status, score: m.home.score === null ? null : `${m.home.score}-${m.away.score}`, notes: m.ratings })),
        classement: o.table.map((t) => `${t.rank}. ${t.club} ${t.points} pts`),
        miseAJourAuto: { active: s.enabled && !s.paused, effectifs: s.lastSquads, scores: s.lastScores, erreur: s.lastError },
        joueurs: { total: s.players, avecPhoto: s.withPhoto },
      };
    },
  }),
  synchroniser_top14: tool({
    title: 'Actualiser le Top 14',
    description: 'Relit tout de suite les effectifs, le calendrier et les scores du Top 14, puis cherche les photos manquantes. Dure environ une minute, sans coupure. Se fait déjà tout seul plusieurs fois par jour.',
    input: none,
    kind: 'action',
    run: (_a, c) => {
      if (!top14Enabled()) return { lancee: false, raison: 'La mise à jour automatique est coupée (TOP14_AUTO=false).' };
      c.limit('top14-sync', 10, 10 * MIN);
      log(c, 'Mise à jour du Top 14 demandée');
      void syncAll(c.db);
      return { lancee: true, suite: 'Appelle « top14 » dans une minute pour voir le résultat.' };
    },
  }),
  feuille_de_match: tool({
    title: 'Enregistrer une vraie feuille de match',
    description:
      'Remplace les compositions estimées d’un match terminé par les vraies : les notes ne vont plus qu’aux joueurs réellement alignés. Utilise « top14 » pour l’identifiant du match, cherche la feuille officielle (15 titulaires et remplaçants, minutes, essais, buteurs, cartons), montre-la à l’utilisateur et attends son accord avant d’enregistrer. N’invente jamais une composition.',
    input: sheetSchema.extend({ match: z.number().int().positive().describe('Identifiant du match donné par « top14 »') }),
    kind: 'action',
    run: ({ match, domicile, exterieur }, c) => {
      const r = saveSheet(c.db, match, { domicile, exterieur });
      log(c, 'Feuille de match enregistrée', { match: r.match, joueurs: r.rated, inconnus: r.unknown });
      return { match: r.match, joueursNotes: r.rated, nomsInconnus: r.unknown, duels: r.closed ? 'Les duels de cette journée sont déjà calculés : dans /admin, « Calculer » la journée applique ces notes.' : 'Les duels tiendront compte de ces notes.' };
    },
  }),
  sauvegarder: tool({
    title: 'Sauvegarder la base',
    description: 'Crée une copie complète de la base sur le serveur (téléchargeable dans /admin, onglet « Base de données »).',
    input: none,
    kind: 'action',
    run: (_a, c) => {
      c.limit('mcp-sauvegarde', 6, 60 * MIN);
      const b = createBackup(c.db);
      log(c, 'Sauvegarde créée', { fichier: b.name });
      return { fichier: b.name, taille: mo(b.size) };
    },
  }),
  annonce: tool({
    title: 'Annonce aux joueurs',
    description: 'Affiche un message en haut de l’accueil de tous les joueurs. Message vide = retire l’annonce. Fais valider le texte par l’utilisateur avant de publier.',
    input: z.object({
      message: z.string().trim().max(300).describe('Texte affiché, ou vide pour retirer l’annonce'),
      niveau: z.enum(['info', 'alerte']).default('info'),
      fin: z.string().optional().describe('Date et heure de fin (ISO 8601), facultative'),
    }),
    kind: 'action',
    run: ({ message, niveau, fin }, c) => {
      const a = setAnnouncement(c.db, message ? { message, level: niveau, endsAt: fin ?? null } : null);
      log(c, message ? 'Annonce publiée' : 'Annonce retirée', message || undefined);
      return { annonce: a };
    },
  }),
  maintenance: tool({
    title: 'Mode maintenance',
    description: 'Ferme (ou rouvre) l’appli à tous les joueurs, avec un message. À n’utiliser que si l’utilisateur le demande.',
    input: z.object({ active: z.boolean(), message: z.string().trim().max(300).optional() }),
    kind: 'coupure',
    run: ({ active, message }, c) => {
      setMaintenance(c.db, active, message);
      log(c, active ? 'Maintenance activée' : 'Maintenance désactivée', message);
      return { maintenance: getMaintenance(c.db) };
    },
  }),
  redemarrer: tool({
    title: 'Redémarrer le jeu',
    description: 'Redémarre uniquement Mon Brémus (une dizaine de secondes de coupure). Utile si le jeu se comporte mal ; inutile après une mise à jour.',
    input: none,
    kind: 'coupure',
    run: (_a, c) => {
      c.limit('mcp-redemarrage', 4, 10 * MIN);
      log(c, 'Redémarrage du serveur');
      restartServer(c.app, c.db);
      return { redemarrage: 'en cours', suite: 'Le jeu revient dans une dizaine de secondes : vérifie avec « resume ».' };
    },
  }),
};

export const describeTools = () =>
  Object.entries(TOOLS).map(([name, t]) => {
    const { $schema: _s, ...inputSchema } = z.toJSONSchema(t.input, { io: 'input' }) as Record<string, unknown>;
    return {
      name,
      title: t.title,
      description: t.description,
      inputSchema,
      annotations: { title: t.title, readOnlyHint: t.kind === 'lecture', destructiveHint: t.kind === 'coupure', idempotentHint: t.kind === 'lecture', openWorldHint: false },
    };
  });
