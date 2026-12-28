// Complète app.json avec ce qui dépend du build : serveur, canal et mises à jour à distance.
// runtimeVersion : à changer uniquement quand un module natif est ajouté, avec la version majeure de l'appli (2.0.0) :
// les téléphones proposent alors d'installer le nouvel APK, ou de passer par le Play Store.
const RUNTIME_VERSION = '1.0.0';

module.exports = ({ config }) => {
  const server = (process.env.EXPO_PUBLIC_API_URL || 'https://bremus.online').trim().replace(/\/+$/, '');
  const canal = process.env.BREMUS_CANAL === 'play' ? 'play' : 'apk';
  return {
    ...config,
    runtimeVersion: RUNTIME_VERSION,
    updates: {
      enabled: true,
      url: `${server}/api/updates/manifest`,
      checkAutomatically: 'ON_LOAD',
      fallbackToCacheTimeout: 0,
      requestHeaders: { 'expo-channel-name': canal },
    },
    extra: { ...(config.extra ?? {}), canal },
  };
};
