// Filet de sécurité : si un écran plante, on garde l'appli debout et on propose de repartir.
import { router, usePathname } from 'expo-router';
import { Component, type ReactNode, useEffect } from 'react';
import { Platform, Text, View } from 'react-native';
import { Button } from '../components/ui';
import { api } from '../lib/api';
import { installedAppVersion } from '../lib/appVersion';
import { colors, fonts, spacing } from '../lib/theme';

function report(error: Error, screen: string) {
  void api('/plantage', { method: 'POST', body: { message: `${error.name} : ${error.message}`.slice(0, 300), screen: screen.slice(0, 120), version: `${Platform.OS} ${installedAppVersion()}` } }).catch(() => undefined);
}

function Message({ retry, home }: { retry: () => void; home: () => void }) {
  return (
    <View accessibilityRole="alert" style={{ flex: 1, minHeight: 420, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: Platform.OS === 'web' ? 'transparent' : colors.bg }}>
      <Text style={{ fontSize: 60 }}>🟥</Text>
      <Text style={{ color: colors.text, fontSize: 22, fontWeight: '900', textAlign: 'center', marginTop: spacing.md, fontFamily: fonts.family }}>Carton rouge pour l’appli</Text>
      <Text style={{ color: colors.muted, fontSize: 15, lineHeight: 22, textAlign: 'center', marginTop: spacing.sm, marginBottom: spacing.lg, maxWidth: 340 }}>
        Cet écran a eu un souci. Rien n’est perdu : l’admin est prévenu, et tu peux réessayer.
      </Text>
      <View style={{ width: '100%', maxWidth: 320 }}>
        <Button title="Réessayer" onPress={retry} />
        <Button title="Revenir à l’accueil" variant="ghost" onPress={home} />
      </View>
    </View>
  );
}

function CrashedScreen({ error, retry }: { error: Error; retry: () => void }) {
  const path = usePathname();
  useEffect(() => report(error, path), [error, path]);
  return (
    <Message
      retry={retry}
      home={() => {
        if (path === '/') retry();
        else router.replace('/');
      }}
    />
  );
}

/** Entoure chaque écran : le titre, le retour et la barre d'onglets restent utilisables. */
export class ScreenGuard extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    return this.state.error ? <CrashedScreen error={this.state.error} retry={() => this.setState({ error: null })} /> : this.props.children;
  }
}

/** Panne plus profonde (navigation, session) : on relance toute l'appli. */
export function AppCrash({ error, retry }: { error: Error; retry: () => void }) {
  useEffect(() => report(error, 'appli'), [error]);
  return (
    <Message
      retry={retry}
      home={() => {
        if (Platform.OS === 'web') window.location.assign('/jouer/');
        else retry();
      }}
    />
  );
}
