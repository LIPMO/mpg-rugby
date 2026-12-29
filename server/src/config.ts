import { existsSync } from 'node:fs';

// Charge le fichier .env s'il existe (fonction native de Node.js, pas besoin de dotenv).
if (existsSync('.env')) process.loadEnvFile('.env');

function required(name: string, fallbackForDev?: string): string {
  const value = process.env[name];
  if (value && value.trim() !== '') return value;
  if (fallbackForDev !== undefined && process.env.NODE_ENV !== 'production') return fallbackForDev;
  throw new Error(`Variable d'environnement manquante : ${name}`);
}

/** Valeur collée dans le .env avec le nom de la variable en double (« LEGAL_NOM=LEGAL_NOM=… ») : on garde la valeur. */
const legal = (name: string) => (process.env[name] ?? '').trim().replace(new RegExp(`^${name}\\s*=\\s*`), '');

/** Empreintes SHA-256 valides d'une liste séparée par des espaces, virgules ou retours à la ligne. */
const fingerprints = (list: string) => [
  ...new Set(
    list
      .split(/[\s,;]+/)
      .map((f) => f.toUpperCase())
      .filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f)),
  ),
];

export const config = {
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '0.0.0.0',
  jwtSecret: required('JWT_SECRET', 'dev-secret-ne-pas-utiliser-en-production'),
  adminKey: required('ADMIN_KEY', 'dev-admin'),
  databasePath: process.env.DATABASE_PATH ?? './data/bremus.db',
  publicUrl: (process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  contactEmail: process.env.CONTACT_EMAIL ?? 'contact@exemple.fr',
  seedDemo: (process.env.SEED_DEMO ?? 'true') === 'true',
  /** Vrais joueurs, calendrier et scores du Top 14 mis à jour tout seuls (sources ouvertes). TOP14_AUTO=false : données à saisir dans /admin. */
  top14Auto: (process.env.TOP14_AUTO ?? 'true') !== 'false',
  /** Calcul automatique d'une journée N heures après son 1er coup d'envoi si les notes sont importées (0 = désactivé). */
  autoCloseHours: Number(process.env.AUTO_CLOSE_HOURS ?? 0),
  /** Dépôt GitHub dont les Releases contiennent l'APK (pour le bandeau « nouvelle version »). Vide = désactivé. */
  appRepo: process.env.APP_REPO ?? 'LIPMO/mpg-rugby',
  /**
   * Site de présentation (/, /regles, /cgu…). SITE_ENABLED=false : l'accueil renvoie directement vers le jeu.
   * SITE_INDEXABLE=false : demande aux moteurs de recherche de ne rien indexer (instance privée).
   */
  siteEnabled: (process.env.SITE_ENABLED ?? 'true') !== 'false',
  siteIndexable: (process.env.SITE_INDEXABLE ?? 'true') !== 'false',
  /** Mentions légales : qui édite le site (la personne qui héberge le jeu) et chez qui. Vide = « à compléter ». */
  legalNom: legal('LEGAL_NOM'),
  legalAdresse: legal('LEGAL_ADRESSE'),
  legalHebergeur: legal('LEGAL_HEBERGEUR'),
  /**
   * Appli Android : clés qui la signent (empreintes SHA-256), pour que les liens d'invitation l'ouvrent directement.
   * L'APK officiel est connu d'avance ; Google Play signe avec sa propre clé, à ajouter dans APP_SHA256.
   */
  appPackage: process.env.APP_PACKAGE ?? 'com.lipmo.bremus',
  appFingerprints: fingerprints(`${process.env.APP_SHA256 ?? ''} 37:0B:19:BC:99:A5:2F:82:40:A6:8D:84:A7:56:31:EB:F7:87:CF:85:FF:A2:B6:2B:E3:3A:40:EB:10:02:8F:51`),
  /**
   * Appli TWA (site web emballé en appli Android) : nom du paquet et empreinte(s) SHA-256
   * de sa clé de signature, publiés dans /.well-known/assetlinks.json pour retirer la barre d'adresse.
   */
  twaPackage: process.env.TWA_PACKAGE ?? 'com.lipmo.bremus.twa',
  twaFingerprints: fingerprints(process.env.TWA_SHA256 ?? ''),
};

if (process.env.NODE_ENV === 'production') {
  if (config.jwtSecret.length < 32 || config.jwtSecret.startsWith('change-moi')) {
    throw new Error('JWT_SECRET doit faire au moins 32 caractères aléatoires.');
  }
  if (config.adminKey.length < 16 || config.adminKey.startsWith('change-moi')) {
    throw new Error('ADMIN_KEY doit faire au moins 16 caractères aléatoires.');
  }
}
