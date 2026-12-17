// 39. Équipe type de la journée : le meilleur XV de la ligue, affiché sur une pelouse (lecture seule).
import { router } from 'expo-router';
import { useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Card, ErrorText, H2, Loading, P } from '../../components/ui';
import { SLOT_NAMES, ratingColor } from '../../lib/rules';
import { colors, radius, spacing } from '../../lib/theme';
import type { TeamOfWeek as TeamOfWeekData, TeamOfWeekPlayer } from '../../lib/types-stats';
import { useApi } from '../../lib/useApi';
import { PlayerAvatar } from '../../components/PlayerAvatar';

// Même disposition que le terrain de la compo : des avants (en haut) à l'arrière (en bas).
const ROWS: number[][] = [[1, 2, 3], [4, 5], [6, 8, 7], [9], [10, 12], [11, 13, 14], [15]];

function lastName(name: string) {
  const parts = name.split(' ');
  return parts.length > 1 ? parts.slice(1).join(' ') : name;
}

function Token({ slot, p, leagueId }: { slot: number; p?: TeamOfWeekPlayer; leagueId: number }) {
  const size = 48;
  return (
    <Pressable
      disabled={!p}
      onPress={() => p && router.push(`/player/${leagueId}/${p.playerId}`)}
      accessibilityRole="button"
      accessibilityLabel={p ? `N°${slot} ${p.name}, ${p.team}, ${p.points} points` : `N°${slot} ${SLOT_NAMES[slot] ?? ''} : personne`}
      style={({ pressed }) => ({ width: 80, alignItems: 'center', opacity: pressed ? 0.7 : 1 })}
    >
      <PlayerAvatar
        size={size}
        photo={p?.photo}
        name={p?.name}
        club={p?.club}
        label={p ? undefined : '–'}
        labelSize={15}
        borderStyle={p ? 'solid' : 'dashed'}
        borderColor={p ? '#ffffff' : 'rgba(255,247,234,0.47)'}
      >
        {p ? (
          <View
            style={{
              position: 'absolute',
              right: -10,
              top: -8,
              minWidth: 26,
              height: 20,
              borderRadius: 10,
              paddingHorizontal: 4,
              backgroundColor: colors.gold,
              borderWidth: 2,
              borderColor: colors.bg,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: colors.bg, fontSize: 10, fontWeight: '900' }}>{p.points}</Text>
          </View>
        ) : null}
        <View
          style={{
            position: 'absolute',
            right: -6,
            bottom: -4,
            width: 20,
            height: 20,
            borderRadius: 10,
            backgroundColor: colors.accent,
            borderWidth: 2,
            borderColor: colors.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: colors.bg, fontSize: 10, fontWeight: '900' }}>{slot}</Text>
        </View>
      </PlayerAvatar>
      <Text numberOfLines={1} style={{ marginTop: 5, color: '#fff', fontSize: 11, fontWeight: '700', maxWidth: 78, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3 }}>
        {p ? lastName(p.name) : SLOT_NAMES[slot] ?? ''}
      </Text>
      {p ? (
        <Text numberOfLines={1} style={{ color: 'rgba(255,247,234,0.78)', fontSize: 9, maxWidth: 78, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3 }}>
          {p.team}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function TeamOfWeek({ leagueId }: { leagueId: number }) {
  const [gameweek, setGameweek] = useState<number | null>(null);
  const { data, error, loading } = useApi<TeamOfWeekData>(`/leagues/${leagueId}/stats/team-of-week${gameweek ? `?gameweek=${gameweek}` : ''}`);
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return loading ? <Loading /> : null;
  if (data.gameweeks.length === 0) return <P muted>Aucune journée jouée pour l’instant : l’équipe type arrive après la 1re journée !</P>;
  const bySlot = new Map(data.players.map((p) => [p.slot, p]));
  const sorted = [...data.players].sort((a, b) => b.points - a.points);

  return (
    <View>
      <H2>⭐ Équipe type — J{data.gameweek}</H2>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs, paddingBottom: spacing.sm }}>
        {data.gameweeks.map((gw) => {
          const active = gw === data.gameweek;
          return (
            <Pressable
              key={gw}
              onPress={() => setGameweek(gw)}
              accessibilityRole="button"
              accessibilityLabel={`Journée ${gw}`}
              style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: active ? colors.accent : colors.cardAlt }}
            >
              <Text style={{ color: active ? colors.onAccent : colors.text, fontWeight: '700' }}>J{gw}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View
        style={{
          borderRadius: radius.lg,
          overflow: 'hidden',
          backgroundColor: '#1d6b40',
          borderWidth: 1,
          borderColor: 'rgba(255,247,234,0.22)',
          paddingVertical: spacing.lg,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
          marginBottom: spacing.md,
        }}
      >
        <LinearGradient pointerEvents="none" colors={['#2a8a52', '#1f7444', '#185c37']} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
        {Array.from({ length: 10 }, (_, i) => (
          <View key={i} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: `${i * 10}%`, height: '10%', backgroundColor: i % 2 ? 'rgba(255,255,255,0.045)' : 'transparent' }} />
        ))}
        <LinearGradient pointerEvents="none" colors={['rgba(255,236,200,0.16)', 'transparent']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '35%' }} />
        {ROWS.map((row, i) => (
          <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-evenly', marginBottom: spacing.md }}>
            {row.map((slot) => (
              <Token key={slot} slot={slot} p={bySlot.get(slot)} leagueId={leagueId} />
            ))}
          </View>
        ))}
        <Text style={{ alignSelf: 'center', color: '#fff', fontWeight: '900', fontSize: 16, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3 }}>
          Total : {data.total} pts
        </Text>
      </View>

      <Card>
        {sorted.map((p) => (
          <Pressable
            key={p.playerId}
            onPress={() => router.push(`/player/${leagueId}/${p.playerId}`)}
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }}
          >
            <Text style={{ width: 30, color: colors.accent, fontWeight: '800' }}>{p.slot}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>
                {p.name}
                {p.realTries ? ` ${'🏉'.repeat(Math.min(p.realTries, 3))}` : ''}
                {p.virtualTry ? ' ✨' : ''}
              </Text>
              <Text style={{ color: colors.faint, fontSize: 12 }}>
                {p.position} • {p.team}
              </Text>
            </View>
            <Text style={{ color: ratingColor(p.rating), fontWeight: '700', width: 40, textAlign: 'center' }}>{p.rating ?? '–'}</Text>
            <Text style={{ color: colors.gold, fontWeight: '800', width: 54, textAlign: 'right' }}>{p.points} pts</Text>
          </Pressable>
        ))}
      </Card>
    </View>
  );
}
