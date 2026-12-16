import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Loading } from '../components/ui';
import { SessionProvider, useSession } from '../lib/session';
import { colors } from '../lib/theme';

function RootNavigator() {
  const { ready, onboarded, user } = useSession();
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
        <Stack.Screen name="settings" options={{ title: 'Réglages' }} />
        <Stack.Screen name="rules" options={{ title: 'Tutoriel & règles' }} />
      </Stack.Protected>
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
