// Feuille de match détaillée
import { useLocalSearchParams } from 'expo-router';
import { Text, View } from 'react-native';
import { Card, ErrorText, H2, InfoBox, Loading, P, Row, Screen } from '../../../components/ui';
import { CARD_INFO, formatDate, SLOT_NAMES } from '../../../lib/rules';
import { colors, spacing } from '../../../lib/theme';
import type { FixtureDetail, TeamResult } from '../../../lib/types';
import { useApi } from '../../../lib/useApi';

export default function MatchScreen() {
  const { leagueId, fixtureId } = useLocalSearchParams<{ leagueId: string; fixtureId: string }>();
  const { data, error, loading, reload } = useApi<FixtureDetail>(`/leagues/${leagueId}/fixtures/${fixtureId}`);

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      {!data && loading ? <Loading /> : null}
      <ErrorText>{error}</ErrorText>
      {data ? (
        <>
          <Card>
            <Text style={{ color: colors.muted, textAlign: 'center' }}>
              Journée {data.round} • Top 14 J{data.gameweek} • {formatDate(data.first_kickoff)}
            </Text>
            <Row style={{ marginTop: spacing.md }}>
              <Text style={{ flex: 1, color: colors.text, fontWeight: '800', fontSize: 17, textAlign: 'right' }}>{data.home.team}</Text>
              <Text style={{ width: 110, textAlign: 'center', color: colors.gold, fontSize: 30, fontWeight: '900' }}>
                {data.status === 'played' ? `${data.home.score}-${data.away.score}` : 'vs'}
              </Text>
              <Text style={{ flex: 1, color: colors.text, fontWeight: '800', fontSize: 17 }}>{data.away.team}</Text>
            </Row>
            {data.result ? (
              <Row style={{ marginTop: spacing.sm }}>
                <Text style={{ flex: 1, color: colors.muted, textAlign: 'right', fontSize: 12 }}>
                  {data.result.home.tries} essai(s) • +{data.result.homeTablePoints} pts {data.result.bonuses.home.join(', ')}
                </Text>
                <View style={{ width: 110 }} />
                <Text style={{ flex: 1, color: colors.muted, fontSize: 12 }}>
                  {data.result.away.tries} essai(s) • +{data.result.awayTablePoints} pts {data.result.bonuses.away.join(', ')}
                </Text>
              </Row>
            ) : null}
          </Card>

          {!data.revealed ? <InfoBox>🤫 Les compos et cartes seront révélées au coup d’envoi ({formatDate(data.first_kickoff)}).</InfoBox> : null}
          {data.revealed && data.status !== 'played' ? <InfoBox tone="warning">Match en cours : résultat après la saisie des stats et le calcul de la journée.</InfoBox> : null}

          {data.preview && data.status !== 'played'
            ? (['home', 'away'] as const).map((side) => {
                const pv = data.preview?.[side];
                return pv ? (
                  <Card key={side}>
                    <H2>{data[side].team}</H2>
                    <P muted>Carte : {pv.card ? `${CARD_INFO[pv.card].emoji} ${CARD_INFO[pv.card].name}` : 'aucune'}</P>
                    {Array.from({ length: 23 }, (_, i) => i + 1).map((s) => (
                      <Text key={s} style={{ color: s <= 15 ? colors.text : colors.muted }}>
                        {s}. {pv.slots[String(s)] ?? '—'}
                      </Text>
                    ))}
                  </Card>
                ) : null;
              })
            : null}

          {data.result ? (
            <>
              <TeamSheet title={data.home.team} team={data.result.home} />
              <TeamSheet title={data.away.team} team={data.result.away} />
              <P muted style={{ fontSize: 12 }}>
                🟢 essai réel • ✨ essai virtuel (note ≥ 7,5 et supérieure à la moyenne défensive adverse) • 🔄 remplaçant entré automatiquement • 🟧 carton orange • ×2 chistera
              </P>
            </>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function TeamSheet({ title, team }: { title: string; team: TeamResult }) {
  return (
    <Card style={{ padding: spacing.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2 style={{ marginBottom: 0 }}>{title}</H2>
        <Text style={{ color: colors.gold, fontWeight: '900', fontSize: 20 }}>{team.score}</Text>
      </Row>
      <P muted style={{ fontSize: 13 }}>
        Carte : {team.cardCancelled ? 'annulée (même carte des deux côtés) ↩️' : team.cardPlayed ? `${CARD_INFO[team.cardPlayed].emoji} ${CARD_INFO[team.cardPlayed].name}` : 'aucune'} •
        Défense avants {team.defenseAverage.AV} / trois-quarts {team.defenseAverage.TQ}
      </P>
      {team.players.map((p) => (
        <View key={p.slot} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }}>
          <Text style={{ width: 26, color: colors.muted, fontWeight: '700' }}>{p.slot}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: p.played ? colors.text : colors.faint }}>
              {p.substitute ? '🔄 ' : ''}
              {p.name}
              {p.cartonOrange ? ' 🟧' : ''}
            </Text>
            <Text style={{ color: colors.faint, fontSize: 11 }}>
              {SLOT_NAMES[p.slot]}
              {p.substitute ? (p.replacedReason === 'absent' ? ' • remplace un absent' : ' • remplace une note trop basse') : ''}
            </Text>
          </View>
          <Text style={{ width: 70, textAlign: 'center' }}>
            {'🟢'.repeat(p.realTries)}
            {p.virtualTry ? '✨' : ''}
          </Text>
          <Text style={{ width: 38, textAlign: 'center', fontWeight: '700', color: ratingColor(p.rating) }}>{p.rating ?? '–'}</Text>
          <Text style={{ width: 44, textAlign: 'right', color: p.points ? colors.gold : colors.faint, fontWeight: '800' }}>
            {p.points}
            {p.doubled ? '×2' : ''}
          </Text>
        </View>
      ))}
    </Card>
  );
}

function ratingColor(r: number | null) {
  if (r === null) return colors.faint;
  if (r >= 7.5) return colors.success;
  if (r < 4.5) return colors.danger;
  return colors.text;
}
