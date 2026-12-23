// ⚔️ Duel express : choisir un adversaire, reprendre un duel en attente, classement du mois.
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, Empty, ErrorText, FadeIn, haptic, Loading, P, Row, Screen, SectionTitle } from '../../components/ui';
import { ordinal, OUTCOME, plural, Ranking, Tiles } from '../../features/play/common';
import { HelpButton } from '../../features/ux';
import { api } from '../../lib/api';
import { alpha, colors, fonts, fs, radius, spacing, useDisplaySettings } from '../../lib/theme';
import type { DuelHub, DuelLevel, DuelView } from '../../lib/types-play';
import { useApi } from '../../lib/useApi';
import { useReloadOnFocus } from '../../lib/usePolling';

const LEVELS: { id: DuelLevel; emoji: string; name: string; text: string; color: string }[] = [
  { id: 'facile', emoji: '🥖', name: 'Facile', text: 'Une équipe de village, un lendemain de fête.', color: '#4ade80' },
  { id: 'normal', emoji: '🏉', name: 'Normal', text: 'À la régulière, effectifs de même valeur.', color: '#f5a524' },
  { id: 'costaud', emoji: '🐂', name: 'Costaud', text: 'Le pack fait peur, et le banc aussi.', color: '#ef4444' },
];

export default function DuelHome() {
  useDisplaySettings();
  const { data: d, error, loading, reload } = useApi<DuelHub>('/duels');
  useReloadOnFocus(() => void reload());
  const [starting, setStarting] = useState<DuelLevel | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function start(level: DuelLevel) {
    if (starting) return;
    haptic();
    setStarting(level);
    setProblem(null);
    try {
      const duel = await api<DuelView>('/duels', { method: 'POST', body: { level } });
      router.push(`/duel/${duel.id}`);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setStarting(null);
    }
  }

  return (
    <Screen refreshing={loading && !!d} onRefresh={reload}>
      <Stack.Screen options={{ headerRight: () => <HelpButton screen="duel" /> }} />
      <ErrorText>{error ?? problem}</ErrorText>
      {!d && loading ? <Loading label="On cherche un adversaire…" /> : null}
      {d ? (
        <>
          <Tiles
            items={[
              { label: 'points', value: d.me.points, color: colors.amberSoft },
              { label: 'V-N-D', value: `${d.me.wins}-${d.me.draws}-${d.me.losses}` },
              { label: d.me.streak > 1 ? 'de suite 🔥' : 'série', value: d.me.streak },
              { label: 'ce mois-ci', value: d.me.rank && d.me.points ? ordinal(d.me.rank) : '–' },
            ]}
          />
          {!d.available ? <Empty emoji="⚔️" title="Bientôt" text="Le duel express ouvrira dès qu’une journée du Top 14 aura été jouée." /> : null}
          {d.pending ? (
            <Card strong>
              <Text style={{ color: colors.text, fontSize: fs(18), fontWeight: '800', fontFamily: fonts.family }}>⏳ Ton adversaire t’attend</Text>
              <P muted>Tu as un duel en préparation. En lancer un autre l’abandonne.</P>
              <Button title="Reprendre mon duel" onPress={() => router.push(`/duel/${d.pending}`)} />
            </Card>
          ) : null}
          {d.available ? (
            <FadeIn>
              <SectionTitle right={<Text style={{ color: d.left ? colors.muted : colors.warning, fontSize: fs(12.5) }}>{d.left ? `encore ${d.left} aujourd’hui` : 'pour le plaisir'}</Text>}>
                Choisis ton adversaire
              </SectionTitle>
              {LEVELS.map((l) => (
                <Pressable
                  key={l.id}
                  disabled={!!starting}
                  accessibilityRole="button"
                  accessibilityLabel={`Duel ${l.name}, ${plural(d.levels[l.id].points, 'point')} en cas de victoire`}
                  onPress={() => void start(l.id)}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: spacing.md,
                    padding: spacing.md,
                    marginBottom: spacing.sm,
                    borderRadius: radius.lg,
                    borderWidth: 1,
                    borderColor: alpha(l.color, 0.5),
                    backgroundColor: alpha(l.color, 0.1),
                    opacity: starting && starting !== l.id ? 0.4 : 1,
                    transform: [{ scale: pressed ? 0.98 : 1 }],
                  })}
                >
                  <Text style={{ fontSize: 34 }}>{l.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontSize: fs(17), fontWeight: '800', fontFamily: fonts.family }}>{l.name}</Text>
                    <Text style={{ color: colors.muted, fontSize: fs(13) }}>{starting === l.id ? 'Tirage de ton équipe…' : l.text}</Text>
                  </View>
                  <View style={{ alignItems: 'center' }}>
                    <Text style={{ color: l.color, fontSize: fs(20), fontWeight: '900' }}>+{d.levels[l.id].points}</Text>
                    <Text style={{ color: colors.faint, fontSize: fs(11) }}>{d.levels[l.id].points > 1 ? 'points' : 'point'}</Text>
                  </View>
                </Pressable>
              ))}
            </FadeIn>
          ) : null}
          {d.recent.length ? (
            <>
              <SectionTitle>Tes derniers duels</SectionTitle>
              <Card style={{ paddingVertical: spacing.xs }}>
                {d.recent.map((r, i) => {
                  const o = OUTCOME[r.outcome];
                  return (
                    <Pressable
                      key={r.id}
                      disabled={!r.sheet}
                      accessibilityRole="button"
                      accessibilityLabel={`${o.label} contre ${r.opponent}, ${r.myScore} à ${r.botScore}`}
                      onPress={() => router.push(`/duel/${r.id}`)}
                      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: colors.border, opacity: pressed ? 0.7 : 1 })}
                    >
                      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: o.color }} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: fs(14.5) }}>
                          {r.emoji} {r.opponent}
                        </Text>
                        <Text style={{ color: colors.faint, fontSize: fs(12) }}>
                          J{r.gameweek} · {LEVELS.find((l) => l.id === r.level)!.name.toLowerCase()}
                        </Text>
                      </View>
                      <Text style={{ color: colors.text, fontWeight: '900', fontSize: fs(16), fontVariant: ['tabular-nums'] }}>
                        {r.myScore} – {r.botScore}
                      </Text>
                      <Text style={{ width: 34, textAlign: 'right', color: r.points ? colors.amberSoft : colors.faint, fontWeight: '800', fontSize: fs(13) }}>{r.points ? `+${r.points}` : '0'}</Text>
                    </Pressable>
                  );
                })}
              </Card>
            </>
          ) : null}
          <SectionTitle>Classement du mois</SectionTitle>
          <Ranking rows={d.ranking} value={(r) => r.points} unit="pts" detail={(r) => `${plural(r.wins, 'victoire')} en ${plural(r.played, 'duel')}`} empty="Gagne un duel pour ouvrir le classement du mois." />
          <Row>
            <P muted style={{ fontSize: fs(12.5) }}>Chaque duel se joue sur une vraie journée passée du Top 14, tirée au sort et dévoilée à la fin.</P>
          </Row>
        </>
      ) : null}
    </Screen>
  );
}
