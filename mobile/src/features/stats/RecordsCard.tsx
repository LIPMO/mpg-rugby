// 41. Records de la ligue.
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { Card, ErrorText, H2, Loading, P } from '../../components/ui';
import { colors } from '../../lib/theme';
import type { LeagueRecords } from '../../lib/types-stats';
import { useApi } from '../../lib/useApi';

export function RecordLine({ emoji, label, value, onPress }: { emoji: string; label: string; value: string; onPress?: () => void }) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: colors.border }}>
      <Text style={{ color: colors.muted, fontSize: 12 }}>
        {emoji} {label}
      </Text>
      <Text style={{ color: colors.text, fontWeight: '600' }}>{value}</Text>
    </Pressable>
  );
}

/** Liste des records ; leagueId absent = archive (pas de lien vers les matchs supprimés). */
export function RecordsList({ records, leagueId }: { records: LeagueRecords; leagueId?: number }) {
  const { bestScore, biggestWin, bestPlayerMatch, longestWinStreak, mostTries } = records;
  const open = (fixtureId: number) => (leagueId ? () => router.push(`/match/${leagueId}/${fixtureId}`) : undefined);
  if (!bestScore) return <P muted>Pas encore de record : il faut jouer !</P>;
  return (
    <>
      <RecordLine emoji="💥" label="Plus gros score" value={`${bestScore.score} pts — ${bestScore.team} (J${bestScore.gameweek})`} onPress={open(bestScore.fixtureId)} />
      {biggestWin ? (
        <RecordLine
          emoji="🪓"
          label="Plus large victoire"
          value={`${biggestWin.winner} ${biggestWin.score} ${biggestWin.loser} (+${biggestWin.margin}, J${biggestWin.gameweek})`}
          onPress={open(biggestWin.fixtureId)}
        />
      ) : null}
      {bestPlayerMatch ? (
        <RecordLine
          emoji="🔥"
          label="Plus de points d’un joueur sur un match"
          value={`${bestPlayerMatch.points} pts — ${bestPlayerMatch.name} (${bestPlayerMatch.team}, J${bestPlayerMatch.gameweek})`}
          onPress={open(bestPlayerMatch.fixtureId)}
        />
      ) : null}
      {longestWinStreak ? (
        <RecordLine
          emoji="🚂"
          label="Plus longue série de victoires"
          value={`${longestWinStreak.count} victoire${longestWinStreak.count > 1 ? 's' : ''} d’affilée — ${longestWinStreak.team} (J${longestWinStreak.fromGameweek} → J${longestWinStreak.toGameweek})`}
        />
      ) : null}
      {mostTries ? (
        <RecordLine
          emoji="🏉"
          label="Le plus d’essais sur une journée"
          value={`${mostTries.tries} essais (${mostTries.realTries} réels + ${mostTries.virtualTries} virtuels) — ${mostTries.team} (J${mostTries.gameweek})`}
          onPress={open(mostTries.fixtureId)}
        />
      ) : null}
    </>
  );
}

export function RecordsCard({ leagueId }: { leagueId: number }) {
  const { data, error, loading } = useApi<LeagueRecords>(`/leagues/${leagueId}/stats/records`);
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return loading ? <Loading /> : null;
  return (
    <>
      <H2>📜 Records de la ligue</H2>
      <Card>
        <RecordsList records={data} leagueId={leagueId} />
      </Card>
    </>
  );
}
