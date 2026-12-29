// Complète app.json avec ce qui dépend du build : serveur, canal et mises à jour à distance.
// runtimeVersion : à changer uniquement quand un module natif est ajouté, avec la version majeure de l'appli (2.0.0) :
// les téléphones proposent alors d'installer le nouvel APK, ou de passer par le Play Store.
const RUNTIME_VERSION = '1.0.0';

module.exports = ({ config }) => {
  const server = (process.env.EXPO_PUBLIC_API_URL || 'https://bremus.online').trim().replace(/\/+$/, '');
  const canal = process.env.BREMUS_CANAL === 'play' ? 'play' : 'apk';
  const site = new URL(/^https?:/i.test(server) ? server : `https://${server}`);
  const https = site.protocol === 'https:';
  return {
    ...config,
    android: {
      ...config.android,
      // Un lien d'invitation (https://…/jouer/rejoindre?code=…) ouvre l'appli : voir /.well-known/assetlinks.json.
      ...(https
        ? { intentFilters: [{ action: 'VIEW', autoVerify: true, data: [{ scheme: 'https', host: site.hostname, pathPrefix: '/jouer' }], category: ['BROWSABLE', 'DEFAULT'] }] }
        : {}),
    },
    // Connexions en clair seulement si le serveur choisi à la compilation est en http:// (essais à la maison).
    plugins: config.plugins.map((p) => (Array.isArray(p) && p[0] === 'expo-build-properties' ? [p[0], { ...p[1], android: { ...p[1].android, usesCleartextTraffic: !https } }] : p)),
    runtimeVersion: RUNTIME_VERSION,
    updates: {
      enabled: true,
      url: `${server}/api/updates/manifest`,
      checkAutomatically: 'ON_LOAD',
      // La dernière version est prise dès l'ouverture, pendant l'écran de démarrage (2,5 s au plus).
      fallbackToCacheTimeout: 2500,
      requestHeaders: { 'expo-channel-name': canal },
    },
    extra: { ...(config.extra ?? {}), canal },
  };
};
