// 42. Classements individuels : marqueurs, essais réels / virtuels, notes, hommes du match.
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Card, ErrorText, H2, Loading, P } from '../../components/ui';
import { ratingColor } from '../../lib/rules';
import { colors, spacing } from '../../lib/theme';
import type { LeaderRow, Leaders } from '../../lib/types-stats';
import { useApi } from '../../lib/useApi';

type Mode = 'scorers' | 'realTries' | 'virtualTries' | 'ratings' | 'mvps';
const MODES: [Mode, string][] = [
  ['scorers', '🎯 Points'],
  ['realTries', '🏉 Essais'],
  ['virtualTries', '✨ Virtuels'],
  ['ratings', '⭐ Notes'],
  ['mvps', '🏅 MVP'],
];

function value(mode: Mode, p: LeaderRow) {
  switch (mode) {
    case 'scorers':
      return `${p.points} pts`;
    case 'realTries':
      return `${p.realTries} 🏉`;
    case 'virtualTries':
      return `${p.virtualTries} ✨`;
    case 'ratings':
      return p.averageRating.toFixed(2);
    case 'mvps':
      return `${p.mvps} 🏅`;
  }
}

export function LeadersCard({ leagueId }: { leagueId: number }) {
  const { data, error, loading } = useApi<Leaders>(`/leagues/${leagueId}/stats/leaders`);
  const [mode, setMode] = useState<Mode>('scorers');
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return loading ? <Loading /> : null;
  const list = data[mode];
  const medals = ['🥇', '🥈', '🥉'];

  return (
    <>
      <H2>👟 Classements des joueurs</H2>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs, paddingBottom: spacing.sm }}>
        {MODES.map(([m, label]) => (
          <Pressable
            key={m}
            onPress={() => setMode(m)}
            accessibilityRole="button"
            style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: mode === m ? colors.accent : colors.cardAlt }}
          >
            <Text style={{ color: mode === m ? colors.bg : colors.text, fontWeight: '700' }}>{label}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <Card>
        {mode === 'ratings' ? <P muted style={{ fontSize: 12 }}>Minimum {data.minMatchesForRating} matchs joués pour être classé.</P> : null}
        {mode === 'mvps' ? <P muted style={{ fontSize: 12 }}>Homme du match : le joueur qui marque le plus de points du match (puis la meilleure note).</P> : null}
        {list.length === 0 ? <P muted>Personne pour l’instant.</P> : null}
        {list.map((p, i) => (
          <Pressable
            key={`${p.team}:${p.playerId}`}
            onPress={() => router.push(`/player/${leagueId}/${p.playerId}`)}
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }}
          >
            <Text style={{ width: 28, color: colors.muted, fontWeight: '800' }}>{medals[i] ?? i + 1}</Text>
            <Text style={{ width: 36, color: colors.accent, fontWeight: '800', fontSize: 11 }}>{p.position ?? ''}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{p.name}</Text>
              <Text style={{ color: colors.faint, fontSize: 12 }}>
                {p.team} • {p.appearances} match{p.appearances > 1 ? 's' : ''} • moy. {p.averageRating.toFixed(1)}
              </Text>
            </View>
            <Text style={{ color: mode === 'ratings' ? ratingColor(p.averageRating) : colors.gold, fontWeight: '800' }}>{value(mode, p)}</Text>
          </Pressable>
        ))}
      </Card>
    </>
  );
}
