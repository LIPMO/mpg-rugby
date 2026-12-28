// Profil d'un manager dans une ligue : écusson, devise, bilan, série, meilleur joueur, succès, derniers résultats.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { TeamBadge } from '../../../components/TeamBadge';
import { Badge, Card, ErrorText, H2, Loading, P, Row, Screen } from '../../../components/ui';
import { colors, radius, spacing } from '../../../lib/theme';
import type { ManagerProfile } from '../../../lib/types-social';
import { useApi } from '../../../lib/useApi';
import { plural } from '../../../lib/typo';

const RESULT_COLOR = { V: colors.success, N: colors.warning, D: colors.danger } as const;
const STREAK_LABEL = { V: 'victoire', N: 'nul', D: 'défaite' } as const;

function dateFr(iso: string) {
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function ManagerScreen() {
  const { leagueId, memberId } = useLocalSearchParams<{ leagueId: string; memberId: string }>();
  const { data, error, loading, reload } = useApi<ManagerProfile>(`/leagues/${leagueId}/members/${memberId}/profile`);
  const m = data?.member;
  const earned = data?.badges.filter((b) => b.earned_at) ?? [];
  const locked = data?.badges.filter((b) => !b.earned_at) ?? [];

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Stack.Screen options={{ title: m ? m.team_name : 'Profil manager' }} />
      {!data && loading ? <Loading /> : null}
      <ErrorText>{error}</ErrorText>
      {data && m ? (
        <>
          <Card style={{ alignItems: 'center' }}>
            <TeamBadge team={m} size={88} />
            <Text style={{ color: colors.text, fontSize: 22, fontWeight: '900', marginTop: spacing.md, textAlign: 'center' }}>
              {m.is_owner ? '👑 ' : ''}
              {m.team_name}
            </Text>
            <Text style={{ color: colors.muted }}>
              {m.username ? `Coaché par ${m.username}` : 'Compte supprimé'}
              {m.is_me ? ' (toi !)' : ''}
            </Text>
            {m.motto ? <Text style={{ color: colors.gold, fontStyle: 'italic', marginTop: spacing.sm, textAlign: 'center' }}>« {m.motto} »</Text> : null}
            {m.is_me && !m.motto ? (
              <P muted style={{ marginTop: spacing.sm, textAlign: 'center' }}>
                Choisis ton écusson et ta devise dans l’onglet 👥 Ligue.
              </P>
            ) : null}
          </Card>

          <Card>
            <H2>📋 Bilan</H2>
            {data.record && data.record.played > 0 ? (
              <>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Stat label="Classement" value={data.rank ? `${data.rank}/${data.teams}` : '—'} color={data.rank === 1 ? colors.gold : colors.text} />
                  <Stat label="Points" value={String(data.record.table_points)} color={colors.accent} />
                  <Stat label="V-N-D" value={`${data.record.won}-${data.record.drawn}-${data.record.lost}`} />
                  <Stat label="Diff." value={`${data.record.points_for - data.record.points_against > 0 ? '+' : ''}${data.record.points_for - data.record.points_against}`} />
                </Row>
                <Row style={{ justifyContent: 'space-between', marginTop: spacing.md }}>
                  <Stat label="Essais" value={String(data.record.tries_for)} />
                  <Stat label="Bonus" value={String(data.record.bonus)} />
                  <Stat label="Messages" value={String(data.messages)} />
                  <Stat
                    label="Série"
                    value={data.streak ? `${data.streak.count} ${data.streak.result}` : '—'}
                    color={data.streak ? RESULT_COLOR[data.streak.result] : colors.text}
                  />
                </Row>
                {data.streak && data.streak.count >= 2 ? (
                  <P muted style={{ marginTop: spacing.sm, fontSize: 13 }}>
                    {data.streak.result === 'V' ? '🔥' : data.streak.result === 'D' ? '🥶' : '🤝'} {data.streak.count} {STREAK_LABEL[data.streak.result]}s d’affilée.
                  </P>
                ) : null}
              </>
            ) : (
              <P muted>Pas encore de match joué. Le bilan arrive après la première journée !</P>
            )}
          </Card>

          {data.bestPlayer ? (
            <Card>
              <H2>⭐ Meilleur joueur</H2>
              <Pressable
                onPress={() => router.push(`/player/${leagueId}/${data.bestPlayer!.playerId}`)}
                accessibilityRole="button"
                accessibilityLabel={`Fiche de ${data.bestPlayer.name}`}
                style={{ flexDirection: 'row', alignItems: 'center' }}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: 16 }}>{data.bestPlayer.name}</Text>
                  <Text style={{ color: colors.faint, fontSize: 12 }}>{plural(data.bestPlayer.matches, 'match')} sous ces couleurs • fiche ›</Text>
                </View>
                <Text style={{ color: colors.gold, fontWeight: '900', fontSize: 18 }}>{data.bestPlayer.points} pts</Text>
              </Pressable>
            </Card>
          ) : null}

          <Card>
            <H2>🏅 Succès ({earned.length}/{data.badges.length})</H2>
            {earned.length === 0 ? <P muted>Aucun succès débloqué pour l’instant.</P> : null}
            {earned.map((b) => (
              <Row key={b.code} style={{ paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }}>
                <Text style={{ fontSize: 26 }}>{b.emoji}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{b.label}</Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>{b.description}</Text>
                </View>
                <Text style={{ color: colors.faint, fontSize: 11, textAlign: 'right' }}>
                  {b.gameweek ? `J${b.gameweek}\n` : ''}
                  {dateFr(b.earned_at!)}
                </Text>
              </Row>
            ))}
            {locked.length ? (
              <>
                <Text style={{ color: colors.muted, fontSize: 13, marginTop: spacing.md, marginBottom: spacing.xs }}>À débloquer</Text>
                <Row style={{ flexWrap: 'wrap', gap: 6 }}>
                  {locked.map((b) => (
                    <View
                      key={b.code}
                      accessibilityLabel={`${b.label} (à débloquer) : ${b.description}`}
                      style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 8, paddingVertical: 4, opacity: 0.55 }}
                    >
                      <Text style={{ color: colors.text, fontSize: 12 }}>
                        {b.emoji} {b.label}
                      </Text>
                    </View>
                  ))}
                </Row>
              </>
            ) : null}
          </Card>

          <Card>
            <H2>📅 Derniers résultats</H2>
            {data.recentResults.length === 0 ? <P muted>Aucun match joué.</P> : null}
            {data.recentResults.map((r) => (
              <Pressable
                key={r.fixtureId}
                onPress={() => router.push(`/match/${leagueId}/${r.fixtureId}`)}
                accessibilityRole="button"
                accessibilityLabel={`Feuille de match de la journée ${r.gameweek}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 8, borderTopWidth: 1, borderColor: colors.border }}
              >
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: RESULT_COLOR[r.result], alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.bg, fontWeight: '900' }}>{r.result}</Text>
                </View>
                <Text style={{ color: colors.muted, width: 36, fontWeight: '700' }}>J{r.gameweek}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text }}>vs {r.opponent}</Text>
                  {r.bonuses.length ? <Text style={{ color: colors.faint, fontSize: 11 }}>{r.bonuses.join(' • ')}</Text> : null}
                </View>
                <Text style={{ color: colors.text, fontWeight: '800' }}>
                  {r.scoreFor} – {r.scoreAgainst}
                </Text>
                <Badge label={`+${r.tablePoints}`} color={colors.accent} />
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

function Stat({ label, value, color = colors.text }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text style={{ color, fontSize: 18, fontWeight: '900' }}>{value}</Text>
      <Text style={{ color: colors.faint, fontSize: 11 }}>{label}</Text>
    </View>
  );
}
