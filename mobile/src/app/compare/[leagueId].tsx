// Comparateur de deux joueurs (stats côte à côte). Ouvert depuis la liste du mercato : /compare/3?a=12&b=34
import { router, Stack, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, ErrorText, H2, Loading, P, Row, Screen } from '../../components/ui';
import { LastRatings } from '../../features/mercato/common';
import { POSITION_LABELS, ratingColor } from '../../lib/rules';
import { colors, spacing } from '../../lib/theme';
import type { ComparedPlayer, CompareResult } from '../../lib/types-mercato';
import { useApi } from '../../lib/useApi';

type Better = 'high' | 'low' | null;

interface Line {
  label: string;
  value: (p: ComparedPlayer) => number | null;
  format?: (v: number) => string;
  better: Better;
  color?: (v: number | null) => string;
}

const one = (v: number) => v.toFixed(1);
const two = (v: number) => (Math.round(v * 100) / 100).toString().replace('.', ',');

const LINES: Line[] = [
  { label: 'Cote', value: (p) => p.player.price, better: null },
  { label: 'Matchs joués', value: (p) => p.summary.matches, better: 'high' },
  { label: 'Note moyenne', value: (p) => p.summary.averageRating, format: one, better: 'high', color: ratingColor },
  { label: 'Forme (3 der.)', value: (p) => p.summary.form, format: one, better: 'high', color: ratingColor },
  { label: 'Meilleure note', value: (p) => p.extra.best_rating, format: one, better: 'high', color: ratingColor },
  { label: 'Minutes / match', value: (p) => p.extra.avg_minutes, better: 'high' },
  { label: 'Points réels', value: (p) => p.summary.points, better: 'high' },
  { label: 'Points / match', value: (p) => p.extra.points_per_match, format: two, better: 'high' },
  { label: 'Essais', value: (p) => p.summary.tries, better: 'high' },
  { label: 'Essais / match', value: (p) => p.extra.tries_per_match, format: two, better: 'high' },
  { label: 'Transformations', value: (p) => p.extra.conversions, better: 'high' },
  { label: 'Pénalités', value: (p) => p.extra.penalties, better: 'high' },
  { label: 'Drops', value: (p) => p.extra.drop_goals, better: 'high' },
];

export default function CompareScreen() {
  const { leagueId, a, b } = useLocalSearchParams<{ leagueId: string; a: string; b: string }>();
  const cmp = useApi<CompareResult>(a && b ? `/leagues/${leagueId}/compare?a=${a}&b=${b}` : null);
  const d = cmp.data;

  return (
    <Screen refreshing={cmp.loading} onRefresh={cmp.reload}>
      <Stack.Screen options={{ title: 'Comparateur ⚖️' }} />
      {!a || !b ? <P muted>Choisis deux joueurs depuis la liste du mercato (bouton ⚖️).</P> : null}
      {!d && cmp.loading ? <Loading /> : null}
      <ErrorText>{cmp.error}</ErrorText>
      {d ? (
        <>
          <Row style={{ alignItems: 'stretch' }}>
            <Head p={d.a} leagueId={leagueId} />
            <Head p={d.b} leagueId={leagueId} />
          </Row>
          <Card>
            <H2>Stats de la saison</H2>
            <CompareRow label="3 dernières notes" left={<LastRatings ratings={d.a.extra.last_ratings} />} right={<LastRatings ratings={d.b.extra.last_ratings} />} />
            {LINES.map((l) => {
              const va = l.value(d.a);
              const vb = l.value(d.b);
              const win = winner(va, vb, l.better);
              const show = (v: number | null, side: 'a' | 'b') => (
                <Text
                  style={{
                    color: l.color ? l.color(v) : win === side ? colors.success : colors.text,
                    fontWeight: win === side ? '900' : '600',
                    fontSize: 16,
                  }}
                >
                  {v == null ? '—' : l.format ? l.format(v) : String(v)}
                  {win === side ? ' ✓' : ''}
                </Text>
              );
              return <CompareRow key={l.label} label={l.label} left={show(va, 'a')} right={show(vb, 'b')} />;
            })}
          </Card>
          <P muted>✓ = meilleur des deux. Les notes ne comptent que les matchs réellement joués.</P>
        </>
      ) : null}
    </Screen>
  );
}

function winner(a: number | null, b: number | null, better: Better): 'a' | 'b' | null {
  if (!better || a == null || b == null || a === b) return null;
  return (better === 'high' ? a > b : a < b) ? 'a' : 'b';
}

function Head({ p, leagueId }: { p: ComparedPlayer; leagueId: string }) {
  const pl = p.player;
  return (
    <Pressable
      style={{ flex: 1 }}
      onPress={() => router.push(`/player/${leagueId}/${pl.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`Voir la fiche de ${pl.first_name} ${pl.last_name}`}
    >
      <Card style={{ flex: 1 }}>
        <Text style={{ color: colors.accent, fontWeight: '900', fontSize: 12 }}>{POSITION_LABELS[pl.position]}</Text>
        <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }} numberOfLines={2}>
          {pl.first_name} {pl.last_name}
        </Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{pl.club}</Text>
        <Text style={{ color: p.owner ? colors.muted : colors.success, fontSize: 12, marginTop: spacing.xs }} numberOfLines={1}>
          {p.owner ? (p.owner.mine ? '✅ Chez toi' : `🔒 ${p.owner.team_name}`) : '🟢 Libre'}
        </Text>
      </Card>
    </Pressable>
  );
}

function CompareRow({ label, left, right }: { label: string; left: ReactNode; right: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.border }}>
      <View style={{ flex: 1, alignItems: 'flex-start' }}>{left}</View>
      <Text style={{ color: colors.muted, fontSize: 12, textAlign: 'center', width: 110 }}>{label}</Text>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}
