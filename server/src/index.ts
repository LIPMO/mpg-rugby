import { buildApp } from './app.ts';
import { config } from './config.ts';
import { openDb } from './db.ts';
import { gameweeksReadyToClose } from './services/admin.ts';
import { getSetting } from './services/adminConsole.ts';
import { startPublications } from './services/appVersion.ts';
import { startClock } from './services/clock.ts';
import { closeGameweekAllLeagues } from './services/gameweeks.ts';
import { seedDemoPlayers, seedGameweeks } from './seed.ts';
import { purgeOldRecords } from './services/journal.ts';
import { bootTop14, startTop14Sync } from './top14/sync.ts';

const db = openDb(config.databasePath);

const gw = seedGameweeks(db);
if (gw) console.log(`📅 ${gw} journées créées (modifiables dans /admin)`);
if (config.top14Auto) {
  try {
    const msg = bootTop14(db);
    if (msg) console.log(`🏉 Top 14 : ${msg}`);
  } catch (e) {
    console.error(`🏉 Top 14 : ${(e as Error).message}`);
  }
}
if (config.seedDemo && !getSetting(db, 'top14.paused')) {
  const n = seedDemoPlayers(db);
  if (n) console.log(`🏉 ${n} joueurs de démonstration créés`);
}

const app = buildApp({ db, webDir: process.env.WEB_DIR ?? '../mobile/dist', logger: true });

app.listen({ port: config.port, host: config.host }).then(() => {
  console.log(`✅ Mon Brémus sur ${config.publicUrl} (port ${config.port})`);
});

// Calcul automatique des journées (option AUTO_CLOSE_HOURS dans .env)
if (config.autoCloseHours > 0) {
  console.log(`⏰ Calcul automatique activé : ${config.autoCloseHours} h après le 1er coup d'envoi`);
  setInterval(() => {
    for (const n of gameweeksReadyToClose(db, config.autoCloseHours)) {
      try {
        closeGameweekAllLeagues(db, n);
        console.log(`⏰ Journée ${n} calculée automatiquement`);
      } catch (e) {
        console.error(`⏰ Journée ${n} : ${(e as Error).message}`);
      }
    }
  }, 10 * 60 * 1000).unref();
}

if (config.top14Auto) startTop14Sync(db);
startClock(db);
if (config.siteEnabled) startPublications();

const purger = () => {
  try {
    purgeOldRecords(db);
  } catch (e) {
    console.error(`🧹 Purge : ${(e as Error).message}`);
  }
};
purger();
setInterval(purger, 24 * 60 * 60 * 1000).unref();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    db.close();
    process.exit(0);
  });
}
