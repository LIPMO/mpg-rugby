// Génère twa/projet/twa-manifest.json pour Bubblewrap (appli Android « TWA » = le site web en plein écran).
// Usage : node twa/generer-manifeste.mjs https://bremus.mondomaine.fr 0.3.0 300 [http://localhost:8765]
//   3e argument : versionCode (entier toujours croissant pour pouvoir mettre à jour l'appli)
//   4e argument : dossier où télécharger les icônes (par défaut : <adresse>/jouer, là où le serveur sert l'appli)
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const [, , adresse, version = '0.1.0', versionCode = '1', iconBase] = process.argv;
if (!adresse) {
  console.error('Usage : node twa/generer-manifeste.mjs https://bremus.mondomaine.fr [version] [versionCode] [adresseIcones]');
  process.exit(1);
}
let url;
try {
  url = new URL(adresse.includes('://') ? adresse : `https://${adresse}`);
} catch {
  console.error(`Adresse invalide : ${adresse}`);
  process.exit(1);
}
if (url.protocol !== 'https:') {
  console.error('Une appli TWA exige une adresse en https:// (le tunnel Cloudflare le fournit).');
  process.exit(1);
}
const host = url.host;
const icons = (iconBase ?? `${url.origin}/jouer`).replace(/\/$/, '');
const web = JSON.parse(readFileSync(new URL('../mobile/public/manifest.webmanifest', import.meta.url), 'utf8'));
const color = web.theme_color.toUpperCase();

const manifest = {
  packageId: process.env.TWA_PACKAGE || 'com.lipmo.bremus.twa',
  host,
  name: web.name,
  launcherName: web.short_name,
  display: 'standalone',
  orientation: 'portrait',
  themeColor: color,
  themeColorDark: color,
  navigationColor: color,
  navigationColorDark: color,
  navigationDividerColor: color,
  navigationDividerColorDark: color,
  backgroundColor: web.background_color.toUpperCase(),
  enableNotifications: true,
  startUrl: '/jouer/?source=twa',
  iconUrl: `${icons}/icons/icon-512.png`,
  maskableIconUrl: `${icons}/icons/maskable-512.png`,
  splashScreenFadeOutDuration: 300,
  signingKey: { path: './cle.keystore', alias: 'cle' },
  appVersionName: version,
  appVersionCode: Number(versionCode),
  appVersion: version,
  shortcuts: [],
  generatorApp: 'bubblewrap-cli',
  fallbackType: 'customtabs',
  features: {},
  alphaDependencies: { enabled: false },
  enableSiteSettingsShortcut: true,
  isChromeOSOnly: false,
  isMetaQuest: false,
  fullScopeUrl: `${url.origin}/`,
  minSdkVersion: 24,
  fingerprints: [],
  additionalTrustedOrigins: [],
  retainedBundles: [],
};

mkdirSync(new URL('./projet/', import.meta.url), { recursive: true });
writeFileSync(new URL('./projet/twa-manifest.json', import.meta.url), JSON.stringify(manifest, null, 2));
console.log(`twa-manifest.json prêt : ${manifest.packageId} → https://${host} (version ${version}, code ${versionCode})`);
