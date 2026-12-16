import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Card, ErrorText, InfoBox, Loading } from '../../components/ui';
import { formatDate } from '../../lib/rules';
import { colors, spacing } from '../../lib/theme';
import type { Fixture, LeagueDetail } from '../../lib/types';
import { useApi } from '../../lib/useApi';

export function FixturesTab({ detail }: { detail: LeagueDetail }) {
  const leagueId = detail.league.id;
  const fixtures = useApi<Fixture[]>(detail.league.status === 'mercato' ? null : `/leagues/${leagueId}/fixtures`);
  if (detail.league.status === 'mercato') return <InfoBox tone="warning">Le calendrier sera généré au lancement de la saison.</InfoBox>;
  if (!fixtures.data) return fixtures.loading ? <Loading /> : <ErrorText>{fixtures.error}</ErrorText>;

  const rounds = new Map<number, Fixture[]>();
  for (const f of fixtures.data) rounds.set(f.round, [...(rounds.get(f.round) ?? []), f]);
  const half = Math.max(...fixtures.data.map((f) => f.round)) / 2;

  return (
    <View>
      {[...rounds.entries()].map(([round, list]) => (
        <Card key={round} style={{ padding: spacing.md }}>
          <Text style={{ color: colors.accent, fontWeight: '800', marginBottom: spacing.xs }}>
            Journée {round} {round <= half ? '(aller)' : '(retour)'} — Top 14 J{list[0].gameweek} • {formatDate(list[0].first_kickoff)}
          </Text>
          {list.map((f) => {
            const mine = f.home_member_id === detail.me.id || f.away_member_id === detail.me.id;
            return (
              <Pressable key={f.id} onPress={() => router.push(`/match/${leagueId}/${f.id}`)}>
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderTopWidth: 1, borderColor: colors.border }}>
                  <Text style={{ flex: 1, color: colors.text, fontWeight: mine ? '800' : '500', textAlign: 'right' }} numberOfLines={1}>
                    {f.home_team}
                  </Text>
                  <Text style={{ width: 80, textAlign: 'center', color: f.status === 'played' ? colors.gold : colors.faint, fontWeight: '800' }}>
                    {f.status === 'played' ? `${f.home_score} - ${f.away_score}` : 'vs'}
                  </Text>
                  <Text style={{ flex: 1, color: colors.text, fontWeight: mine ? '800' : '500' }} numberOfLines={1}>
                    {f.away_team}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </Card>
      ))}
    </View>
  );
}
