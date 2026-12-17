// 43. Palmarès / Temple de la renommée : champions et classements finaux des saisons passées.
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, ErrorText, H2, InfoBox, Loading, P } from '../../components/ui';
import { formatDate } from '../../lib/rules';
import { colors, spacing } from '../../lib/theme';
import type { ArchivedSeason, SeasonHistory } from '../../lib/types-stats';
import { useApi } from '../../lib/useApi';
import { NewSeasonButton } from './NewSeasonButton';
import { RecordsList } from './RecordsCard';

const MEDALS = ['🥇', '🥈', '🥉'];

function SeasonCard({ s }: { s: ArchivedSeason }) {
  const [open, setOpen] = useState(false);
  const topScorer = s.leaders.scorers[0];
  const shown = open ? s.standings : s.standings.slice(0, 3);
  return (
    <Card>
      <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 12 }}>
        SAISON {s.season}
        {s.startGameweek ? ` • J${s.startGameweek}${s.endGameweek ? ` → J${s.endGameweek}` : ''}` : ''}
      </Text>
      <Text style={{ color: colors.gold, fontWeight: '900', fontSize: 18, marginVertical: 4 }}>
        🏆 {s.champion ? s.champion.team : 'Pas de champion'}
      </Text>
      {s.champion ? (
        <Text style={{ color: colors.faint, fontSize: 12, marginBottom: spacing.sm }}>
          {s.champion.username ?? 'compte supprimé'} • {s.champion.points ?? 0} pts
        </Text>
      ) : null}
      {shown.map((r) => (
        <View key={`${r.member_id}-${r.rank}`} style={{ flexDirection: 'row', paddingVertical: 3 }}>
          <Text style={{ width: 30, color: colors.muted }}>{MEDALS[r.rank - 1] ?? `${r.rank}.`}</Text>
          <Text style={{ flex: 1, color: colors.text }} numberOfLines={1}>
            {r.team_name}
          </Text>
          <Text style={{ color: colors.faint, fontSize: 12, width: 70, textAlign: 'center' }}>
            {r.won}-{r.drawn}-{r.lost}
          </Text>
          <Text style={{ color: colors.accent, fontWeight: '800', width: 50, textAlign: 'right' }}>{r.table_points} pts</Text>
        </View>
      ))}
      {topScorer ? (
        <P muted style={{ fontSize: 12, marginTop: spacing.sm }}>
          🎯 Meilleur marqueur : {topScorer.name} ({topScorer.team}) — {topScorer.points} pts
        </P>
      ) : null}
      {open ? (
        <View style={{ marginTop: spacing.sm }}>
          <RecordsList records={s.records} />
          <P muted style={{ fontSize: 11 }}>Archivée le {formatDate(s.archivedAt)}</P>
        </View>
      ) : null}
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" style={{ paddingTop: spacing.sm }}>
        <Text style={{ color: colors.accent, fontWeight: '700' }}>{open ? '▲ Réduire' : '▼ Classement complet et records'}</Text>
      </Pressable>
    </Card>
  );
}

export function PalmaresCard({ leagueId, onSeasonStarted }: { leagueId: number; onSeasonStarted: () => void }) {
  const { data, error, loading, reload } = useApi<SeasonHistory>(`/leagues/${leagueId}/seasons`);
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return loading ? <Loading /> : null;

  return (
    <View>
      <H2>🏛️ Temple de la renommée</H2>
      <P muted>Saison en cours : n°{data.currentSeason}</P>
      {data.canStartNewSeason ? (
        <Card>
          <P>La saison est terminée ! En tant que président, tu peux l’envoyer au palmarès et relancer un mercato.</P>
          <NewSeasonButton
            leagueId={leagueId}
            onDone={() => {
              void reload();
              onSeasonStarted();
            }}
          />
        </Card>
      ) : null}
      {data.hallOfFame.length === 0 ? (
        <InfoBox>Aucun titre pour l’instant : le premier champion de la ligue entrera ici dans la légende. 🏆</InfoBox>
      ) : (
        <Card>
          {data.hallOfFame.map((h, i) => (
            <View key={`${h.name}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: i ? 1 : 0, borderColor: colors.border }}>
              <Text style={{ fontSize: 20, width: 34 }}>{i === 0 ? '👑' : '🏆'}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }}>{h.name}</Text>
                <Text style={{ color: colors.faint, fontSize: 12 }}>
                  {h.teams.join(', ')} • saison{h.seasons.length > 1 ? 's' : ''} {[...h.seasons].sort((a, b) => a - b).join(', ')}
                </Text>
              </View>
              <Text style={{ color: colors.gold, fontWeight: '900' }}>{'🏆'.repeat(Math.min(h.titles, 5))}</Text>
            </View>
          ))}
        </Card>
      )}
      {data.seasons.length ? <H2>📚 Palmarès</H2> : null}
      {data.seasons.map((s) => (
        <SeasonCard key={s.season} s={s} />
      ))}
    </View>
  );
}
