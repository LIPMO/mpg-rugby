import { existsSync } from 'node:fs';

// Charge le fichier .env s'il existe (fonction native de Node.js, pas besoin de dotenv).
if (existsSync('.env')) process.loadEnvFile('.env');

function required(name: string, fallbackForDev?: string): string {
  const value = process.env[name];
  if (value && value.trim() !== '') return value;
  if (fallbackForDev !== undefined && process.env.NODE_ENV !== 'production') return fallbackForDev;
  throw new Error(`Variable d'environnement manquante : ${name}`);
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  host: process.env.HOST ?? '0.0.0.0',
  jwtSecret: required('JWT_SECRET', 'dev-secret-ne-pas-utiliser-en-production'),
  adminKey: required('ADMIN_KEY', 'dev-admin'),
  databasePath: process.env.DATABASE_PATH ?? './data/bremus.db',
  publicUrl: (process.env.PUBLIC_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
  contactEmail: process.env.CONTACT_EMAIL ?? 'contact@exemple.fr',
  seedDemo: (process.env.SEED_DEMO ?? 'true') === 'true',
  /** Calcul automatique d'une journée N heures après son 1er coup d'envoi si les notes sont importées (0 = désactivé). */
  autoCloseHours: Number(process.env.AUTO_CLOSE_HOURS ?? 0),
  /** Dépôt GitHub dont les Releases contiennent l'APK (pour le bandeau « nouvelle version »). Vide = désactivé. */
  appRepo: process.env.APP_REPO ?? 'LIPMO/mpg-rugby',
  smtp: {
    host: process.env.SMTP_HOST ?? '',
    port: Number(process.env.SMTP_PORT ?? 587),
    user: process.env.SMTP_USER ?? '',
    pass: process.env.SMTP_PASS ?? '',
    from: process.env.SMTP_FROM ?? 'Mon Brémus <no-reply@exemple.fr>',
  },
};

if (process.env.NODE_ENV === 'production') {
  if (config.jwtSecret.length < 32 || config.jwtSecret.startsWith('change-moi')) {
    throw new Error('JWT_SECRET doit faire au moins 32 caractères aléatoires.');
  }
  if (config.adminKey.length < 16 || config.adminKey.startsWith('change-moi')) {
    throw new Error('ADMIN_KEY doit faire au moins 16 caractères aléatoires.');
  }
}
