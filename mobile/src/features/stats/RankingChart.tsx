// 40. Courbe d'évolution du classement journée par journée (dessinée en Views, sans bibliothèque).
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Card, ErrorText, H2, Loading, P } from '../../components/ui';
import { colors, spacing } from '../../lib/theme';
import type { RankingHistory } from '../../lib/types-stats';
import { useApi } from '../../lib/useApi';

const HEIGHT = 220;
const PAD = { left: 34, right: 16, top: 14, bottom: 26 };

type Pt = { x: number; y: number };

function Segment({ a, b, color, thickness }: { a: Pt; b: Pt; color: string; thickness: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.sqrt(dx * dx + dy * dy);
  const angle = Math.atan2(dy, dx);
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (a.x + b.x) / 2 - length / 2,
        top: (a.y + b.y) / 2 - thickness / 2,
        width: length,
        height: thickness,
        borderRadius: thickness / 2,
        backgroundColor: color,
        transform: [{ rotate: `${angle}rad` }],
      }}
    />
  );
}

export function RankingChart({ leagueId }: { leagueId: number }) {
  const { data, error, loading } = useApi<RankingHistory>(`/leagues/${leagueId}/stats/ranking-history`);
  const [selected, setSelected] = useState<number | null>(null);
  const [width, setWidth] = useState(0);
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return loading ? <Loading /> : null;
  if (data.gameweeks.length === 0) return <P muted>La courbe se dessinera après la 1re journée jouée.</P>;

  const teamId = selected ?? data.myMemberId;
  const team = data.teams.find((t) => t.member_id === teamId) ?? data.teams[0];
  const n = data.gameweeks.length;
  const count = Math.max(data.teamCount, 2);
  const innerW = Math.max(width - PAD.left - PAD.right, 1);
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (n === 1 ? innerW / 2 : (i * innerW) / (n - 1));
  const y = (rank: number) => PAD.top + ((rank - 1) * innerH) / (count - 1);
  const labelEvery = Math.ceil(n / 8);
  const points = team.ranks.map((r, i) => ({ x: x(i), y: y(r) }));
  const last = team.ranks.at(-1);
  const best = Math.min(...team.ranks);
  const worst = Math.max(...team.ranks);

  return (
    <View>
      <H2>📈 Évolution du classement</H2>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs, paddingBottom: spacing.sm }}>
        {data.teams.map((t) => {
          const active = t.member_id === team.member_id;
          return (
            <Pressable
              key={t.member_id}
              onPress={() => setSelected(t.member_id)}
              accessibilityRole="button"
              accessibilityLabel={`Voir la courbe de ${t.team_name}`}
              style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: active ? colors.accent : colors.cardAlt }}
            >
              <Text style={{ color: active ? colors.bg : colors.text, fontWeight: '700' }}>
                {t.member_id === data.myMemberId ? '⭐ ' : ''}
                {t.team_name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Card style={{ paddingHorizontal: spacing.sm }}>
        <View
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          style={{ height: HEIGHT, width: '100%' }}
          accessible
          accessibilityLabel={`Classement de ${team.team_name} : ${team.ranks.map((r, i) => `J${data.gameweeks[i]} ${r}e`).join(', ')}`}
        >
          {width > 0 ? (
            <>
              {/* Lignes de rang (1er en haut) */}
              {Array.from({ length: data.teamCount }, (_, i) => i + 1).map((r) => (
                <View key={r} pointerEvents="none" style={{ position: 'absolute', left: PAD.left, right: PAD.right, top: y(r), borderTopWidth: 1, borderColor: r === 1 ? 'rgba(245,197,81,0.33)' : colors.border }}>
                  <Text style={{ position: 'absolute', left: -PAD.left + 2, top: -8, width: PAD.left - 6, textAlign: 'right', color: r === 1 ? colors.gold : colors.faint, fontSize: 11, fontWeight: '700' }}>
                    {r === 1 ? '1er' : `${r}e`}
                  </Text>
                </View>
              ))}
              {/* Les autres équipes, en filigrane */}
              {data.teams
                .filter((t) => t.member_id !== team.member_id)
                .map((t) =>
                  t.ranks.slice(1).map((r, i) => (
                    <Segment key={`${t.member_id}-${i}`} a={{ x: x(i), y: y(t.ranks[i]) }} b={{ x: x(i + 1), y: y(r) }} color="#94a3b833" thickness={2} />
                  )),
                )}
              {/* L'équipe choisie */}
              {points.slice(1).map((p, i) => (
                <Segment key={i} a={points[i]} b={p} color={colors.accent} thickness={3} />
              ))}
              {points.map((p, i) => (
                <View
                  key={i}
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    left: p.x - 6,
                    top: p.y - 6,
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    backgroundColor: team.ranks[i] === 1 ? colors.gold : colors.accent,
                    borderWidth: 2,
                    borderColor: colors.bg,
                  }}
                />
              ))}
              {/* Axe des journées */}
              {data.gameweeks.map((gw, i) =>
                i % labelEvery === 0 || i === n - 1 ? (
                  <Text key={gw} style={{ position: 'absolute', top: HEIGHT - PAD.bottom + 8, left: x(i) - 16, width: 32, textAlign: 'center', color: colors.faint, fontSize: 11 }}>
                    J{gw}
                  </Text>
                ) : null,
              )}
            </>
          ) : null}
        </View>
      </Card>
      <P muted>
        {team.team_name} : {last === 1 ? '1er' : `${last}e`} actuellement ({team.points.at(-1)} pts) • meilleur rang : {best === 1 ? '1er' : `${best}e`} • pire : {worst === 1 ? '1er' : `${worst}e`}
      </P>
    </View>
  );
}
