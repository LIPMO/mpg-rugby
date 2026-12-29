import { router, Stack, DarkTheme, ThemeProvider } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform, useWindowDimensions, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Backdrop, Loading } from '../components/ui';
import { TabBar } from '../components/TabBar';
import { startCommunityPolling } from '../lib/community';
import { OtaBanner, useOtaUpdates } from '../lib/ota';
import { SessionProvider, useSession } from '../lib/session';
import { NOTIFS_SUPPORTED, setupNotifications, syncNotifications, urlFromResponse } from '../lib/notifications';
import { colors, fonts, loadDisplaySettings, useDisplaySettings } from '../lib/theme';
import { AppCrash, ScreenGuard } from '../features/CrashScreen';
import { HeaderIcon, installDisplaySettings } from '../features/ux';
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
  const { width } = useWindowDimensions();
  useOtaUpdates();

  useEffect(() => (loggedIn ? startCommunityPolling() : undefined), [loggedIn]);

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
      <View style={{ flex: 1, backgroundColor: Platform.OS === 'web' ? 'transparent' : colors.bg, justifyContent: 'center' }}>
        <Backdrop />
        <Loading label="On sort la planche à saucisson…" />
      </View>
    );
  }
  const tab = { headerShown: false, animation: reduceMotion ? 'none' : 'fade' } as const;
  return (
    <>
    <Stack
      screenLayout={({ children }) => <ScreenGuard>{children}</ScreenGuard>}
      screenOptions={({ navigation }) => ({
        // Écran ouvert directement (lien, notification) : il n'y a pas de retour, on propose l'accueil.
        headerLeft: navigation.canGoBack() ? undefined : () => <HomeButton />,
        headerStyle: { backgroundColor: Platform.OS === 'web' ? 'rgba(26,17,12,0.72)' : colors.header },
        headerShadowVisible: false,
        headerTintColor: colors.amberSoft,
        // Sur le web, le titre s'arrête avant les boutons de droite.
        headerTitleStyle: { fontWeight: '700', color: colors.text, fontFamily: fonts.family, ...(Platform.OS === 'web' ? { maxWidth: width - 142 } : null) },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: Platform.OS === 'web' ? 'transparent' : colors.bg },
        animation: reduceMotion ? 'none' : 'slide_from_right',
      })}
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
        <Stack.Screen name="index" options={{ ...tab, title: 'Mon Brémus' }} />
        <Stack.Screen name="parties" options={{ ...tab, title: 'Jouer' }} />
        <Stack.Screen name="bar" options={{ ...tab, title: 'Le Bar' }} />
        <Stack.Screen name="messages" options={{ ...tab, title: 'Messages' }} />
        <Stack.Screen name="potes" options={{ ...tab, title: 'Potes' }} />
        <Stack.Screen name="dm/[userId]" options={{ title: 'Message privé' }} />
        <Stack.Screen name="profil/[userId]" options={{ title: 'Profil' }} />
        <Stack.Screen name="moderation" options={{ title: 'Modération' }} />
        <Stack.Screen name="league/[id]" options={{ title: 'Ligue' }} />
        <Stack.Screen name="match/[leagueId]/[fixtureId]" options={{ title: 'Feuille de match' }} />
        <Stack.Screen name="player/[leagueId]/[playerId]" options={{ title: 'Fiche joueur' }} />
        <Stack.Screen name="compare/[leagueId]" options={{ title: 'Comparateur' }} />
        <Stack.Screen name="manager/[leagueId]/[memberId]" options={{ title: 'Profil manager' }} />
        <Stack.Screen name="settings" options={{ title: 'Réglages' }} />
        <Stack.Screen name="top14/index" options={{ title: 'Top 14' }} />
        <Stack.Screen name="top14/match/[id]" options={{ title: 'Match' }} />
        <Stack.Screen name="top14/club/[name]" options={{ title: 'Club' }} />
        <Stack.Screen name="top14/joueur/[id]" options={{ title: 'Fiche joueur' }} />
        <Stack.Screen name="pronos" options={{ title: 'Pronos' }} />
        <Stack.Screen name="duel/index" options={{ title: 'Duel express' }} />
        <Stack.Screen name="duel/[id]" options={{ title: 'Duel express' }} />
        <Stack.Screen name="jeux/index" options={{ title: 'Jeux de comptoir' }} />
        <Stack.Screen name="jeux/[game]" options={{ title: 'Jeux de comptoir' }} />
        <Stack.Screen name="rules" options={{ title: 'Tutoriel & règles' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="recherche" options={{ title: 'Recherche' }} />
        <Stack.Screen name="calendrier" options={{ title: 'Calendrier' }} />
      </Stack.Protected>
      {/* Lien d'invitation : accessible connecté ou non (le code est gardé jusqu'à la connexion) */}
      <Stack.Screen name="rejoindre" options={{ title: 'Rejoindre une ligue' }} />
    </Stack>
    {loggedIn && onboarded ? <TabBar /> : null}
    <TopBanner />
    </>
  );
}

export { AppCrash as ErrorBoundary };

function HomeButton() {
  return (
    <View style={{ marginLeft: Platform.OS === 'web' ? 12 : 0, marginRight: 8 }}>
      <HeaderIcon label="Accueil" onPress={() => router.replace('/')}>
        🏠
      </HeaderIcon>
    </View>
  );
}

const NAV_THEME = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: colors.accent,
    background: Platform.OS === 'web' ? 'transparent' : colors.bg,
    card: colors.header,
    text: colors.text,
    border: 'transparent',
    notification: colors.saucisson,
  },
};

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <StatusBar style="light" />
        <ThemeProvider value={NAV_THEME}>
          <RootNavigator />
        </ThemeProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}

/** Bandeau « nouvelle version prête » posé en haut, sous la barre d'état. */
function TopBanner() {
  const insets = useSafeAreaInsets();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: insets.top + 44, left: 0, right: 0, alignItems: 'center' }}>
      <View style={{ width: '100%', maxWidth: 560 }}>
        <OtaBanner />
      </View>
    </View>
  );
}
