// Bandeau « nouvelle version de l'APK disponible » (Android uniquement : sur le web, le site est toujours à jour).
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import { api } from '../lib/api';
import { installedAppVersion } from '../lib/appVersion';
import { PLAY_STORE } from '../lib/canal';
import { alpha, colors, radius, spacing } from '../lib/theme';

interface AppVersion {
  latest: { version: string; apkUrl: string | null; releaseUrl: string } | null;
}

/** Compare deux versions « 1.2.3 » ; > 0 si a est plus récente que b. */
export function compareVersions(a: string, b: string) {
  const pa = a.replace(/^v/, '').split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
  const pb = b.replace(/^v/, '').split(/[.-]/).map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

const major = (v: string) => Number.parseInt(v.replace(/^v/, ''), 10) || 0;

/** Un nouvel APK n'est utile que si la partie native change (version majeure) : le reste arrive tout seul. */
export const needsNewApk = (latest: string, installed: string) => major(latest) > major(installed);

export function UpdateBanner() {
  const [latest, setLatest] = useState<AppVersion['latest']>(null);
  const current = installedAppVersion();

  useEffect(() => {
    if (Platform.OS !== 'android' || PLAY_STORE) return;
    api<AppVersion>('/app-version')
      .then((r) => setLatest(r.latest))
      .catch(() => undefined);
  }, []);

  if (!latest || !needsNewApk(latest.version, current)) return null;
  return (
    <Pressable onPress={() => void Linking.openURL(latest.apkUrl ?? latest.releaseUrl)}>
      <View
        style={{
          backgroundColor: alpha(colors.success, 0.12),
          borderColor: alpha(colors.success, 0.45),
          borderWidth: 1,
          borderRadius: radius.md,
          padding: spacing.md,
          marginBottom: spacing.md,
        }}
      >
        <Text style={{ color: colors.text, fontWeight: '800' }}>⬆️ Mise à jour {latest.version} disponible</Text>
        <Text style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>
          Tu as la {current}. Touche ici pour télécharger le nouvel APK, puis installe-le par-dessus (tes données sont gardées).
        </Text>
      </View>
    </Pressable>
  );
}
