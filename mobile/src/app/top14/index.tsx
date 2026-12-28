// 🏉 Le vrai Top 14 : résultats et calendrier, classement, meilleurs joueurs.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, useWindowDimensions, View } from 'react-native';
import { PlayerAvatar } from '../../components/PlayerAvatar';
import { Card, Empty, ErrorText, FadeIn, Loading, P, Screen, SectionTitle, Segmented } from '../../components/ui';
import { byDay, ClubCrest, Credits, FormDots, longDay, hour, MatchRow, RoundPicker } from '../../features/top14/common';
import { HelpButton, OfflineBanner } from '../../features/ux';
import { dec, POSITION_LABELS } from '../../lib/rules';
import { colors, fonts, fs, spacing, useDisplaySettings } from '../../lib/theme';
import type { Leader, Round, TableRow, Top14 } from '../../lib/types-play';
import { useApi } from '../../lib/useApi';
import { usePolling } from '../../lib/usePolling';

type Tab = 'resultats' | 'classement' | 'joueurs';

export default function Top14Screen() {
  useDisplaySettings();
  const params = useLocalSearchParams<{ onglet?: string; round?: string }>();
  const hub = useApi<Top14>('/top14');
  const [tab, setTab] = useState<Tab>(params.onglet === 'classement' || params.onglet === 'joueurs' ? params.onglet : 'resultats');
  const [picked, setPicked] = useState<number | null>(Number(params.round) || null);
  const number = picked ?? hub.data?.current ?? null;
  const round = useApi<Round>(number ? `/top14/rounds/${number}` : null);
  const d = hub.data;
  const live = d?.rounds.some((r) => r.state === 'live') ?? false;
  usePolling(() => {
    void hub.reload();
    void round.reload();
  }, 60_000, live);
  const shown = round.data?.number === number ? round.data : null;

  return (
    <Screen
      refreshing={hub.loading && !!d}
      onRefresh={() => {
        void hub.reload();
        void round.reload();
      }}
    >
      <Stack.Screen options={{ title: d ? `Top 14 · ${d.season}` : 'Top 14', headerRight: () => <HelpButton screen="top14" /> }} />
      <OfflineBanner since={hub.offlineSince} />
      <ErrorText>{hub.error ?? round.error}</ErrorText>
      {!d && hub.loading ? <Loading label="On relève les compteurs…" /> : null}
      {d && !d.available ? <Empty emoji="🏉" title="Pas encore de saison" text="Le calendrier du Top 14 arrivera ici dès qu’il sera chargé sur le serveur." /> : null}
      {d?.available ? (
        <>
          <Segmented<Tab>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'resultats', label: '🏉 Matchs' },
              { value: 'classement', label: '📊 Classement' },
              { value: 'joueurs', label: '⭐ Joueurs' },
            ]}
          />
          <View style={{ height: spacing.md }} />
          {tab === 'resultats' && number ? (
            <>
              <RoundPicker rounds={d.rounds} value={number} onChange={setPicked} />
              {!shown ? round.loading ? <Loading /> : null : <RoundCard round={shown} />}
            </>
          ) : null}
          {tab === 'classement' ? <Table rows={d.table} /> : null}
          {tab === 'joueurs' ? (
            <>
              <Leaders title="🏉 Marqueurs d’essais" unit="essais" rows={d.leaders.tries} />
              <Leaders title="🎯 Marqueurs de points" unit="pts" rows={d.leaders.points} />
              <Leaders title="⭐ Notes moyennes" unit="" decimals rows={d.leaders.ratings} note="Notes estimées par le jeu d’après les vrais scores, pour les joueurs alignés au moins une journée sur deux." />
            </>
          ) : null}
          <Credits>{d.credits}</Credits>
        </>
      ) : null}
    </Screen>
  );
}

function RoundCard({ round }: { round: Round }) {
  const line = round.closed
    ? '✅ Journée terminée, duels calculés.'
    : round.finished === round.total
      ? '⏳ Tous les matchs sont joués : les duels se calculent dans la foulée.'
      : round.matches.some((m) => m.provisional)
        ? '📅 La Ligue n’a pas encore fixé tous les horaires de cette journée.'
        : round.duelsAt
          ? `⏱ Duels des ligues calculés ${longDay(round.duelsAt)} vers ${hour(round.duelsAt)}.`
          : '⏱ Duels calculés 3 h après le dernier match.';
  return (
    <FadeIn>
      {byDay(round.matches).map((g) => (
        <View key={g.day}>
          <SectionTitle>{g.day}</SectionTitle>
          <Card style={{ paddingVertical: spacing.xs }}>
            {g.matches.map((m, i) => (
              <MatchRow key={m.id} match={m} first={i === 0} onPress={() => router.push(`/top14/match/${m.id}`)} />
            ))}
          </Card>
        </View>
      ))}
      <P muted style={{ fontSize: fs(13), marginLeft: spacing.xs }}>{line}</P>
    </FadeIn>
  );
}

const ZONES = [
  { until: 2, label: 'Demi-finales', color: '#4ade80' },
  { until: 6, label: 'Barrages', color: '#f5a524' },
  { until: 12, label: null, color: 'transparent' },
  { until: 13, label: 'Access match', color: '#fb923c' },
  { until: 14, label: 'Relégation', color: '#ef4444' },
] as const;

function Table({ rows }: { rows: TableRow[] }) {
  const { width } = useWindowDimensions();
  const wide = width >= 620;
  const num = { width: 28, textAlign: 'center' as const, color: colors.text, fontSize: fs(13.5), fontVariant: ['tabular-nums' as const] };
  const head = { ...num, color: colors.muted, fontSize: fs(12), fontWeight: '700' as const };
  return (
    <FadeIn>
      <Card style={{ paddingHorizontal: spacing.sm, paddingVertical: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}>
          <Text style={[head, { width: 28 }]}>#</Text>
          <Text style={[head, { flex: 1, textAlign: 'left' }]}>Club</Text>
          <Text style={head}>J</Text>
          {wide ? <Text style={[head, { width: 66 }]}>V-N-D</Text> : null}
          <Text style={[head, { width: 44 }]}>Diff.</Text>
          <Text style={head}>Bo.</Text>
          {wide ? <Text style={[head, { width: 118 }]}>Forme</Text> : null}
          <Text style={[head, { width: 34 }]}>Pts</Text>
        </View>
        {rows.map((r) => {
          const zone = ZONES.find((z) => r.rank <= z.until)!;
          const diff = r.pointsFor - r.pointsAgainst;
          return (
            <Pressable
              key={r.club}
              accessibilityRole="button"
              accessibilityLabel={`${r.rank}, ${r.club}, ${r.points} points`}
              onPress={() => router.push(`/top14/club/${encodeURIComponent(r.club)}`)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 7, borderTopWidth: 1, borderColor: colors.border, opacity: pressed ? 0.7 : 1 })}
            >
              <View style={{ width: 28, flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ width: 4, height: 26, borderRadius: 2, backgroundColor: zone.color }} />
                <Text style={{ flex: 1, textAlign: 'center', color: colors.muted, fontWeight: '800', fontSize: fs(14) }}>{r.rank}</Text>
              </View>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 2 }}>
                <ClubCrest club={r.club} size={26} />
                <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontWeight: '700', fontSize: fs(14.5), fontFamily: fonts.family }}>{r.club}</Text>
              </View>
              <Text style={num}>{r.played}</Text>
              {wide ? <Text style={[num, { width: 66 }]}>{r.won}-{r.drawn}-{r.lost}</Text> : null}
              <Text style={[num, { width: 44 }]}>{diff > 0 ? `+${diff}` : diff}</Text>
              <Text style={num}>{r.bonus}</Text>
              {wide ? <View style={{ width: 118, alignItems: 'center' }}><FormDots form={r.form} /></View> : null}
              <Text style={[num, { width: 34, color: colors.accent, fontWeight: '900', fontSize: fs(16) }]}>{r.points}</Text>
            </Pressable>
          );
        })}
      </Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.sm, marginLeft: spacing.xs }}>
        {ZONES.filter((z) => z.label).map((z) => (
          <View key={z.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: z.color }} />
            <Text style={{ color: colors.muted, fontSize: fs(12) }}>{z.label}</Text>
          </View>
        ))}
      </View>
    </FadeIn>
  );
}

function Leaders({ title, unit, rows, decimals, note }: { title: string; unit: string; rows: Leader[]; decimals?: boolean; note?: string }) {
  if (!rows.length) return null;
  return (
    <FadeIn>
      <SectionTitle>{title}</SectionTitle>
      <Card style={{ paddingVertical: spacing.xs }}>
        {rows.map((p, i) => {
          // Même rang pour les ex æquo.
          const rank = rows.findIndex((x) => x.value === p.value) + 1;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="button"
              accessibilityLabel={`${rank}, ${p.first_name} ${p.last_name}, ${p.club}, ${p.value} ${unit}`}
              onPress={() => router.push(`/top14/joueur/${p.id}`)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: colors.border, opacity: pressed ? 0.7 : 1 })}
            >
              <Text style={{ width: 20, textAlign: 'center', color: rank <= 3 ? colors.gold : colors.muted, fontWeight: '900', fontSize: fs(14) }}>{rank}</Text>
              <PlayerAvatar size={40} photo={p.photo} name={`${p.first_name} ${p.last_name}`} club={p.club} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: fs(15) }}>
                  {p.first_name} {p.last_name}
                </Text>
                <Text numberOfLines={1} style={{ color: colors.muted, fontSize: fs(12.5) }}>
                  {POSITION_LABELS[p.position]} · {p.club}
                </Text>
              </View>
              <Text style={{ color: colors.amberSoft, fontWeight: '900', fontSize: fs(18), fontVariant: ['tabular-nums'] }}>
                {decimals ? dec(p.value) : p.value}
                {unit ? <Text style={{ color: colors.faint, fontSize: fs(12), fontWeight: '600' }}> {unit === 'essais' && p.value < 2 ? 'essai' : unit}</Text> : null}
              </Text>
            </Pressable>
          );
        })}
      </Card>
      {note ? <P muted style={{ fontSize: fs(12), marginLeft: spacing.xs }}>{note}</P> : null}
    </FadeIn>
  );
}
