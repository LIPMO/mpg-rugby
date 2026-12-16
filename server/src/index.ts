import { buildApp } from './app.ts';
import { config } from './config.ts';
import { openDb } from './db.ts';
import { seedDemoPlayers, seedGameweeks } from './seed.ts';

const db = openDb(config.databasePath);

const gw = seedGameweeks(db);
if (gw) console.log(`📅 ${gw} journées créées (modifiables dans /admin)`);
if (config.seedDemo) {
  const n = seedDemoPlayers(db);
  if (n) console.log(`🏉 ${n} joueurs de démonstration créés`);
}

const app = buildApp({ db, webDir: process.env.WEB_DIR ?? '../mobile/dist', logger: true });

app.listen({ port: config.port, host: config.host }).then(() => {
  console.log(`✅ Mon Brémus sur ${config.publicUrl} (port ${config.port})`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, async () => {
    await app.close();
    db.close();
    process.exit(0);
  });
}
