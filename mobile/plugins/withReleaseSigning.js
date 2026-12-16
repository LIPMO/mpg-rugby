// Plugin Expo : signe l'APK "release" avec TA clé si les variables d'environnement
// BREMUS_KEYSTORE, BREMUS_KEYSTORE_PASSWORD, BREMUS_KEY_ALIAS et BREMUS_KEY_PASSWORD existent
// (c'est le cas sur GitHub Actions si tu as ajouté les secrets). Sinon, la clé de debug standard est utilisée.
const { withAppBuildGradle } = require('expo/config-plugins');

const SIGNING = `
        release {
            if (System.getenv("BREMUS_KEYSTORE")) {
                storeFile file(System.getenv("BREMUS_KEYSTORE"))
                storePassword System.getenv("BREMUS_KEYSTORE_PASSWORD")
                keyAlias System.getenv("BREMUS_KEY_ALIAS")
                keyPassword System.getenv("BREMUS_KEY_PASSWORD")
            }
        }`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (!src.includes('BREMUS_KEYSTORE')) {
      // 1) Ajoute la config de signature "release" juste après la config "debug"
      src = src.replace(/(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/, `$1${SIGNING}`);
      // 2) Le build "release" l'utilise quand la clé est fournie
      src = src.replace(
        /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/,
        '$1signingConfig System.getenv("BREMUS_KEYSTORE") ? signingConfigs.release : signingConfigs.debug',
      );
    }
    cfg.modResults.contents = src;
    return cfg;
  });
};
