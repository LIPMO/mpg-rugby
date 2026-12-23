// Un club du Top 14 : saison, effectif réel, calendrier.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PlayerAvatar } from '../../../components/PlayerAvatar';
import { Card, ErrorText, Loading, Row, Screen, SectionTitle, Segmented } from '../../../components/ui';
import { ClubCrest, Credits, FormDots, MatchRow } from '../../../features/top14/common';
import { dec, POSITION_LABELS, POSITIONS, ratingColor } from '../../../lib/rules';
import { alpha, colors, fonts, fs, radius, spacing, useDisplaySettings } from '../../../lib/theme';
import type { ClubDetail, ClubPlayer } from '../../../lib/types-play';
import { useApi } from '../../../lib/useApi';

type Tab = 'effectif' | 'matchs';

export default function ClubScreen() {
  useDisplaySettings();
  const { name } = useLocalSearchParams<{ name: string }>();
  const { data: c, error, loading, reload } = useApi<ClubDetail>(`/top14/clubs/${encodeURIComponent(name)}`);
  const [tab, setTab] = useState<Tab>('effectif');
  const r = c?.row;
  return (
    <Screen refreshing={loading && !!c} onRefresh={reload}>
      <Stack.Screen options={{ title: c?.club ?? 'Club' }} />
      {!c && loading ? <Loading /> : null}
      <ErrorText>{error}</ErrorText>
      {c ? (
        <>
          <View style={{ borderRadius: radius.lg, overflow: 'hidden', marginBottom: spacing.md, borderWidth: 1, borderColor: colors.borderStrong }}>
            <LinearGradient colors={[alpha(c.colors[0], 0.6), 'rgba(26,17,12,0.7)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: spacing.lg }}>
              <Row style={{ gap: spacing.lg }}>
                <ClubCrest club={c.club} size={72} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontSize: fs(22), fontWeight: '900', letterSpacing: -0.4, fontFamily: fonts.family }}>{c.full}</Text>
                  <Text style={{ color: colors.text, opacity: 0.8, fontSize: fs(13.5), marginTop: 2, marginBottom: 8 }}>
                    {c.rank ? `${c.rank === 1 ? '1er' : `${c.rank}e`} du Top 14` : 'Top 14'} · {c.players.length} joueurs
                  </Text>
                  {r ? <FormDots form={r.form} size={20} /> : null}
                </View>
              </Row>
              {r ? (
                <Row style={{ marginTop: spacing.lg, justifyContent: 'space-between' }}>
                  <Stat label="Points" value={r.points} strong />
                  <Stat label="V-N-D" value={`${r.won}-${r.drawn}-${r.lost}`} />
                  <Stat label="Marqués" value={r.pointsFor} />
                  <Stat label="Encaissés" value={r.pointsAgainst} />
                  <Stat label="Bonus" value={r.bonus} />
                </Row>
              ) : null}
            </LinearGradient>
          </View>
          <Segmented<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'effectif', label: '👕 Effectif' },
              { value: 'matchs', label: '📅 Matchs' },
            ]}
          />
          <View style={{ height: spacing.sm }} />
          {tab === 'effectif'
            ? POSITIONS.map((pos) => {
                const list = c.players.filter((p) => p.position === pos);
                return list.length ? (
                  <View key={pos}>
                    <SectionTitle right={<Text style={{ color: colors.faint, fontSize: fs(12) }}>note · cote</Text>}>{POSITION_LABELS[pos]}</SectionTitle>
                    <Card style={{ paddingVertical: spacing.xs }}>
                      {list.map((p, i) => (
                        <PlayerRow key={p.id} p={p} club={c.club} first={i === 0} />
                      ))}
                    </Card>
                  </View>
                ) : null;
              })
            : null}
          {tab === 'matchs' ? (
            <Card style={{ paddingVertical: spacing.xs }}>
              {c.matches.map((m, i) => (
                <MatchRow
                  key={m.id}
                  match={m}
                  first={i === 0}
                  highlight={c.club}
                  onPress={() => router.push(`/top14/match/${m.id}`)}
                  footer={
                    <Text style={{ color: colors.faint, fontSize: fs(12), marginTop: 2 }}>
                      J{m.gameweek}
                      {m.kickoff ? ` · ${new Date(m.kickoff).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })}` : ''}
                    </Text>
                  }
                />
              ))}
            </Card>
          ) : null}
          <Credits>{c.credits}</Credits>
        </>
      ) : null}
    </Screen>
  );
}

function Stat({ label, value, strong }: { label: string; value: number | string; strong?: boolean }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ color: strong ? colors.amberSoft : colors.text, fontSize: fs(19), fontWeight: '900', fontVariant: ['tabular-nums'] }}>{value}</Text>
      <Text style={{ color: colors.text, opacity: 0.7, fontSize: fs(11) }}>{label}</Text>
    </View>
  );
}

function PlayerRow({ p, club, first }: { p: ClubPlayer; club: string; first: boolean }) {
  const facts = [
    p.nation,
    p.matches ? `${p.matches} match${p.matches > 1 ? 's' : ''}` : 'pas encore joué',
    p.season_tries ? `${p.season_tries} essai${p.season_tries > 1 ? 's' : ''}` : null,
    p.under20 ? 'espoir' : null,
    p.on_loan ? 'prêté' : null,
  ].filter(Boolean);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${p.first_name} ${p.last_name}, cote ${p.price}`}
      onPress={() => router.push(`/top14/joueur/${p.id}`)}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 7, borderTopWidth: first ? 0 : 1, borderColor: colors.border, opacity: pressed ? 0.7 : 1 })}
    >
      <PlayerAvatar size={38} photo={p.photo} name={`${p.first_name} ${p.last_name}`} club={club} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: fs(14.5) }}>
          {p.first_name} {p.last_name} {p.unavailable ? '🚑' : ''}
        </Text>
        <Text numberOfLines={1} style={{ color: colors.muted, fontSize: fs(12) }}>{facts.join(' · ')}</Text>
      </View>
      <Text style={{ color: ratingColor(p.avg_rating), fontWeight: '800', fontSize: fs(14), width: 34, textAlign: 'right' }}>{p.avg_rating ? dec(p.avg_rating) : '–'}</Text>
      <Text style={{ color: colors.gold, fontWeight: '900', fontSize: fs(15), width: 32, textAlign: 'right' }}>{p.price}</Text>
    </Pressable>
  );
}
