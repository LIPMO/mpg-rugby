import { router, Stack } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Loading } from '../components/ui';
import { SessionProvider, useSession } from '../lib/session';
import { NOTIFS_SUPPORTED, setupNotifications, syncNotifications, urlFromResponse } from '../lib/notifications';
import { colors, loadDisplaySettings, useDisplaySettings } from '../lib/theme';
import { installDisplaySettings } from '../features/ux';
import { installPwa } from '../lib/pwa';
import { installWebStyles } from '../lib/webStyles';

installWebStyles();
installPwa();
installDisplaySettings();
void loadDisplaySettings();

function RootNavigator() {
  const { ready, onboarded, user } = useSession();
  const loggedIn = !!user;
  const { reduceMotion } = useDisplaySettings();

  // Une fois connecté : autorisation, relève en arrière-plan, et ouverture de l'écran visé
  // quand on touche une notification.
  useEffect(() => {
    if (!loggedIn || !NOTIFS_SUPPORTED) return;
    void setupNotifications()
      .then((ok) => (ok ? syncNotifications() : undefined))
      .catch(() => undefined);
    const open = (r: Notifications.NotificationResponse | null) => {
      const url = urlFromResponse(r);
      if (url) router.push(url as never);
    };
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      open(last);
      void Notifications.clearLastNotificationResponseAsync();
    }
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [loggedIn]);

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}>
        <Loading label="Mise en place de la mêlée…" />
      </View>
    );
  }
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { fontWeight: '700' },
        contentStyle: { backgroundColor: colors.bg },
        animation: reduceMotion ? 'none' : 'default',
      }}
    >
      {/* 1er lancement : assistant de bienvenue */}
      <Stack.Protected guard={!onboarded}>
        <Stack.Screen name="welcome" options={{ headerShown: false }} />
      </Stack.Protected>
      {/* Pas connecté : écran de connexion */}
      <Stack.Protected guard={onboarded && !user}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
      </Stack.Protected>
      {/* Connecté : l'application */}
      <Stack.Protected guard={onboarded && !!user}>
        <Stack.Screen name="index" options={{ title: 'Mon Brémus' }} />
        <Stack.Screen name="league/[id]" options={{ title: 'Ligue' }} />
        <Stack.Screen name="match/[leagueId]/[fixtureId]" options={{ title: 'Feuille de match' }} />
        <Stack.Screen name="player/[leagueId]/[playerId]" options={{ title: 'Fiche joueur' }} />
        <Stack.Screen name="compare/[leagueId]" options={{ title: 'Comparateur' }} />
        <Stack.Screen name="manager/[leagueId]/[memberId]" options={{ title: 'Profil manager' }} />
        <Stack.Screen name="settings" options={{ title: 'Réglages' }} />
        <Stack.Screen name="rules" options={{ title: 'Tutoriel & règles' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="recherche" options={{ title: 'Recherche' }} />
        <Stack.Screen name="calendrier" options={{ title: 'Calendrier' }} />
      </Stack.Protected>
      {/* Lien d'invitation : accessible connecté ou non (le code est gardé jusqu'à la connexion) */}
      <Stack.Screen name="rejoindre" options={{ title: 'Rejoindre une ligue' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="light" />
        <RootNavigator />
      </SessionProvider>
    </SafeAreaProvider>
  );
}
