// 🎯 Jeux de comptoir : les mini-jeux, mes records et le meneur de la semaine.
import { router, Stack } from 'expo-router';
import { Text, View } from 'react-native';
import { ErrorText, Loading, P, Screen } from '../../components/ui';
import { GAME_IDS, GAME_INFO } from '../../features/games/info';
import { ordinal, PlayCard } from '../../features/play/common';
import { HelpButton } from '../../features/ux';
import { colors, fs, spacing, useDisplaySettings } from '../../lib/theme';
import type { GamesHub } from '../../lib/types-play';
import { useApi } from '../../lib/useApi';
import { useReloadOnFocus } from '../../lib/usePolling';

export default function GamesHome() {
  useDisplaySettings();
  const { data, error, loading, reload } = useApi<GamesHub>('/jeux');
  useReloadOnFocus(() => void reload());
  return (
    <Screen refreshing={loading && !!data} onRefresh={reload}>
      <Stack.Screen options={{ headerRight: () => <HelpButton screen="games" /> }} />
      <P muted>De quoi patienter jusqu’au week-end. Ton meilleur score de la semaine compte au classement, remis à zéro chaque lundi.</P>
      <ErrorText>{error}</ErrorText>
      {!data && loading ? <Loading /> : null}
      {GAME_IDS.map((id) => {
        const g = GAME_INFO[id];
        const s = data?.games[id];
        return (
          <PlayCard key={id} icon={g.emoji} title={g.name} text={g.tagline} onPress={() => router.push(`/jeux/${id}`)}>
            {s ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: spacing.sm, marginTop: spacing.md, paddingTop: spacing.sm, borderTopWidth: 1, borderColor: colors.border }}>
                <Text style={{ color: colors.muted, fontSize: fs(12.5) }}>
                  Ton record : <Text style={{ color: colors.text, fontWeight: '800' }}>{s.best ?? '–'}</Text>
                  {s.rank ? ` · ${ordinal(s.rank)} cette semaine` : ''}
                </Text>
                <Text numberOfLines={1} style={{ color: colors.muted, fontSize: fs(12.5) }}>
                  {s.leader ? (
                    <>
                      👑 {s.leader.username} <Text style={{ color: colors.amberSoft, fontWeight: '800' }}>{s.leader.score}</Text>
                    </>
                  ) : (
                    'Première place à prendre'
                  )}
                </Text>
              </View>
            ) : null}
          </PlayCard>
        );
      })}
    </Screen>
  );
}
