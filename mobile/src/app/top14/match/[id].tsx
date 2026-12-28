// Un vrai match du Top 14 : score, forme des deux clubs, feuille de match notée.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PlayerAvatar } from '../../../components/PlayerAvatar';
import { Button, Card, ErrorText, InfoBox, Loading, P, Row, Screen, Segmented } from '../../../components/ui';
import { byDay, ClubCrest, Credits, FormDots, hour, kickLabel, statusOf } from '../../../features/top14/common';
import { dec, POSITION_LABELS, ratingColor } from '../../../lib/rules';
import { alpha, colors, fonts, fs, radius, spacing, useDisplaySettings } from '../../../lib/theme';
import type { RealMatchDetail, SheetPlayer } from '../../../lib/types-play';
import { useApi } from '../../../lib/useApi';
import { usePolling } from '../../../lib/usePolling';

export default function RealMatchScreen() {
  useDisplaySettings();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: m, error, loading, reload } = useApi<RealMatchDetail>(`/top14/matches/${id}`);
  const [side, setSide] = useState<'home' | 'away'>('home');
  usePolling(() => void reload(), 60_000, m?.status === 'live');
  const known = m && m.home.score !== null && m.away.score !== null;
  const st = m ? statusOf(m) : null;

  return (
    <Screen refreshing={loading && !!m} onRefresh={reload}>
      <Stack.Screen options={{ title: m ? `${m.home.club} – ${m.away.club}` : 'Match' }} />
      {!m && loading ? <Loading /> : null}
      <ErrorText>{error}</ErrorText>
      {m && st ? (
        <>
          <View style={{ borderRadius: radius.lg, overflow: 'hidden', marginBottom: spacing.md, borderWidth: 1, borderColor: colors.borderStrong }}>
            <LinearGradient colors={[alpha(m.home.colors[0], 0.55), 'rgba(26,17,12,0.65)', alpha(m.away.colors[0], 0.55)]} start={{ x: 0, y: 0.2 }} end={{ x: 1, y: 0.8 }} style={{ padding: spacing.lg }}>
              <Text style={{ color: colors.text, textAlign: 'center', fontSize: fs(13), opacity: 0.85 }}>
                Journée {m.gameweek}
                {` · ${byDay([m])[0].day}${m.kickoff ? ` · ${kickLabel(m)}` : ''}`}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: spacing.md }}>
                <TeamHead club={m.home.club} rank={m.home.rank} />
                <View style={{ alignItems: 'center', minWidth: 116 }}>
                  <Text style={{ color: colors.text, fontSize: known ? 38 : 26, fontWeight: '900', letterSpacing: -1, fontVariant: ['tabular-nums'], fontFamily: fonts.family }}>
                    {known ? `${m.home.score} – ${m.away.score}` : m.kickoff && !m.provisional ? hour(m.kickoff) : 'vs'}
                  </Text>
                  <Text style={{ color: m.status === 'scheduled' ? colors.muted : st.color, fontWeight: '800', fontSize: fs(12.5) }}>{m.status === 'scheduled' ? 'À venir' : st.label}</Text>
                </View>
                <TeamHead club={m.away.club} rank={m.away.rank} />
              </View>
              {known && m.home.tries !== null && m.away.tries !== null ? (
                <Text style={{ color: colors.text, textAlign: 'center', marginTop: spacing.sm, fontSize: fs(13), opacity: 0.85 }}>
                  Essais : {m.home.tries} – {m.away.tries}
                </Text>
              ) : null}
            </LinearGradient>
          </View>

          <Card style={{ paddingVertical: spacing.md }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <FormDots form={m.home.form} />
              <Text style={{ color: colors.muted, fontSize: fs(12), fontWeight: '700' }}>FORME</Text>
              <FormDots form={m.away.form} />
            </Row>
            <Row style={{ justifyContent: 'space-between', marginTop: spacing.md }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: fs(16) }}>{m.home.points}</Text>
              <Text style={{ color: colors.muted, fontSize: fs(12), fontWeight: '700' }}>POINTS AU CLASSEMENT</Text>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: fs(16) }}>{m.away.points}</Text>
            </Row>
          </Card>

          {m.status === 'scheduled' ? (
            <>
              <Button title="🔮 Faire mon prono" onPress={() => router.push(`/pronos?round=${m.gameweek}`)} />
              <InfoBox>La feuille de match notée apparaîtra ici après la rencontre.</InfoBox>
            </>
          ) : null}

          {m.home.players.length || m.away.players.length ? (
            <>
              <Segmented<'home' | 'away'>
                value={side}
                onChange={setSide}
                options={[
                  { value: 'home', label: m.home.club },
                  { value: 'away', label: m.away.club },
                ]}
              />
              <View style={{ height: spacing.md }} />
              <Sheet players={m[side].players} club={m[side].club} />
              <P muted style={{ fontSize: fs(12) }}>
                {m.ratings === 'composition réelle'
                  ? 'Composition réelle du match. Les notes sont estimées par le jeu d’après le vrai score et les vrais marqueurs.'
                  : 'Composition, minutes et notes estimées par le jeu d’après le vrai score du match.'}
              </P>
            </>
          ) : m.status !== 'scheduled' ? (
            <InfoBox>Les notes tombent dès que le score final est connu.</InfoBox>
          ) : null}
          <Credits>{m.credits}</Credits>
        </>
      ) : null}
    </Screen>
  );
}

function TeamHead({ club, rank }: { club: string; rank: number | null }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Fiche de ${club}`} onPress={() => router.push(`/top14/club/${encodeURIComponent(club)}`)} style={{ flex: 1, alignItems: 'center' }}>
      <ClubCrest club={club} size={54} />
      <Text numberOfLines={2} style={{ color: colors.text, fontWeight: '800', fontSize: fs(14.5), marginTop: 8, textAlign: 'center', fontFamily: fonts.family }}>
        {club}
      </Text>
      {rank ? <Text style={{ color: colors.text, opacity: 0.75, fontSize: fs(12) }}>{rank === 1 ? '1er' : `${rank}e`}</Text> : null}
    </Pressable>
  );
}

function Sheet({ players, club }: { players: SheetPlayer[]; club: string }) {
  const starters = players.filter((p) => p.started);
  const bench = players.filter((p) => !p.started);
  const best = players.reduce<SheetPlayer | null>((b, p) => (!b || p.rating > b.rating ? p : b), null);
  const block = (title: string, list: SheetPlayer[]) =>
    list.length ? (
      <Card style={{ paddingVertical: spacing.sm }}>
        <Text style={{ color: colors.accent, fontWeight: '800', fontSize: fs(14), marginVertical: spacing.xs }}>{title}</Text>
        {list.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            accessibilityLabel={`${p.first_name} ${p.last_name}, note ${p.rating}`}
            onPress={() => router.push(`/top14/joueur/${p.id}`)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 7, borderTopWidth: 1, borderColor: colors.border, opacity: pressed ? 0.7 : 1 })}
          >
            <PlayerAvatar size={36} photo={p.photo} name={`${p.first_name} ${p.last_name}`} club={club} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: fs(14.5) }}>
                {p.first_name} {p.last_name} {p.id === best?.id ? '⭐' : ''}
              </Text>
              <Text numberOfLines={1} style={{ color: colors.muted, fontSize: fs(12) }}>
                {POSITION_LABELS[p.position]} · {p.minutes}′{actions(p)}
              </Text>
            </View>
            <View style={{ backgroundColor: ratingColor(p.rating), borderRadius: radius.sm, minWidth: 42, paddingVertical: 4, alignItems: 'center' }}>
              <Text style={{ color: colors.bg, fontWeight: '900', fontSize: fs(14) }}>{dec(p.rating)}</Text>
            </View>
          </Pressable>
        ))}
      </Card>
    ) : null;
  return (
    <>
      {block('Titulaires', starters)}
      {block('Entrés en jeu', bench)}
    </>
  );
}

function actions(p: SheetPlayer) {
  const n = (v: number, one: string, many = `${one}s`) => (v ? ` · ${v} ${v > 1 ? many : one}` : '');
  return `${n(p.tries, 'essai')}${n(p.conversions, 'transfo')}${n(p.penalties, 'pénalité')}${n(p.drop_goals, 'drop')}`;
}
