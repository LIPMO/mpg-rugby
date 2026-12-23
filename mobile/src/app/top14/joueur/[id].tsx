// Fiche d'un joueur ouverte depuis le Top 14 : sa saison, et où il en est dans mes ligues.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Badge, ErrorText, Loading, Screen } from '../../../components/ui';
import { PlayerSheet } from '../../../features/top14/PlayerSheet';
import { colors, fs, spacing, useDisplaySettings } from '../../../lib/theme';
import type { PlayerEverywhere } from '../../../lib/types-play';
import { useApi } from '../../../lib/useApi';

export default function Top14PlayerScreen() {
  useDisplaySettings();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: d, error, loading, reload } = useApi<PlayerEverywhere>(`/top14/players/${id}`);
  return (
    <Screen refreshing={loading && !!d} onRefresh={reload}>
      <Stack.Screen options={{ title: d ? `${d.player.first_name} ${d.player.last_name}` : 'Joueur' }} />
      {!d && loading ? <Loading /> : null}
      <ErrorText>{error}</ErrorText>
      {d ? (
        <PlayerSheet detail={d}>
          {d.leagues.length ? (
            <View style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: spacing.sm }}>
              {d.leagues.map((l) => (
                <Pressable
                  key={l.id}
                  accessibilityRole="button"
                  onPress={() => router.push(`/player/${l.id}/${d.player.id}`)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 5 }}
                >
                  <Text numberOfLines={1} style={{ flex: 1, color: colors.muted, fontSize: fs(13) }}>{l.name}</Text>
                  {l.owner?.mine ? (
                    <Badge label="Dans ton effectif" color={colors.success} />
                  ) : l.owner ? (
                    <Badge label={`Chez ${l.owner.team}`} color={colors.muted} />
                  ) : (
                    <Badge label={l.status === 'mercato' ? 'Libre : enchérir ›' : 'Libre'} color={colors.accent} />
                  )}
                </Pressable>
              ))}
            </View>
          ) : null}
        </PlayerSheet>
      ) : null}
    </Screen>
  );
}
