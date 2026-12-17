// Bandeau en haut de l'accueil : annonce de l'organisateur du serveur et mode maintenance (réglés dans /admin).
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { api } from '../lib/api';
import { colors, radius, spacing } from '../lib/theme';
import type { AnnouncementState } from '../lib/types-admin';

const REFRESH_MS = 2 * 60 * 1000;

export function AnnouncementBanner() {
  const [state, setState] = useState<AnnouncementState | null>(null);
  // Une annonce « info » peut être masquée jusqu'à la prochaine (repérée par sa date de mise à jour).
  const [hidden, setHidden] = useState<string | null>(null);

  const load = useCallback(() => {
    api<AnnouncementState>('/announcement')
      .then(setState)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  if (!state) return null;
  const { announcement, maintenance } = state;
  return (
    <>
      {maintenance ? (
        <View
          accessibilityRole="alert"
          style={{
            backgroundColor: '#451a03',
            borderColor: colors.warning,
            borderWidth: 1,
            borderRadius: radius.md,
            padding: spacing.md,
            marginBottom: spacing.md,
          }}
        >
          <Text style={{ color: colors.text, fontWeight: '800' }}>🛠️ Maintenance en cours</Text>
          <Text style={{ color: '#fde68a', fontSize: 13, marginTop: 2 }}>{maintenance.message}</Text>
          <Pressable onPress={load} accessibilityRole="button" accessibilityLabel="Vérifier si la maintenance est terminée" hitSlop={8}>
            <Text style={{ color: colors.warning, fontSize: 13, fontWeight: '700', marginTop: spacing.sm }}>↻ Réessayer</Text>
          </Pressable>
        </View>
      ) : null}
      {announcement && hidden !== announcement.updatedAt ? (
        <View
          accessibilityRole={announcement.level === 'alerte' ? 'alert' : 'summary'}
          style={{
            flexDirection: 'row',
            gap: spacing.sm,
            backgroundColor: announcement.level === 'alerte' ? '#450a0a' : '#0c4a6e',
            borderColor: announcement.level === 'alerte' ? colors.danger : colors.accent,
            borderWidth: 1,
            borderRadius: radius.md,
            padding: spacing.md,
            marginBottom: spacing.md,
          }}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '800' }}>
              {announcement.level === 'alerte' ? '⚠️ Important' : '📣 Le mot de l’organisateur'}
            </Text>
            <Text style={{ color: colors.text, fontSize: 14, marginTop: 2 }}>{announcement.message}</Text>
          </View>
          {announcement.level === 'info' ? (
            <Pressable
              onPress={() => setHidden(announcement.updatedAt)}
              accessibilityRole="button"
              accessibilityLabel="Masquer l’annonce"
              hitSlop={12}
            >
              <Text style={{ color: colors.muted, fontSize: 18 }}>✕</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </>
  );
}
