// Calendrier des journées : dates, statut et ma confrontation de chaque journée, ligue par ligue.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Badge, Card, ErrorText, Loading, P, Row, Screen, Segmented } from '../components/ui';
import { HelpButton, OfflineBanner } from '../features/ux';
import { formatDate } from '../lib/rules';
import { colors, fs, spacing, useDisplaySettings } from '../lib/theme';
import type { LeagueSummary } from '../lib/types';
import type { CalendarGameweek, LeagueCalendar } from '../lib/types-ux';
import { useApi } from '../lib/useApi';

const STATUS: Record<CalendarGameweek['status'], { label: string; color: string }> = {
  upcoming: { label: 'À venir', color: colors.muted },
  live: { label: 'En cours', color: colors.warning },
  played: { label: 'Terminée', color: colors.success },
};

export default function Calendrier() {
  useDisplaySettings();
  const params = useLocalSearchParams<{ leagueId?: string }>();
  const leagues = useApi<LeagueSummary[]>('/leagues');
  const [picked, setPicked] = useState<string | null>(params.leagueId ?? null);
  const leagueId = picked ?? (leagues.data?.[0] ? String(leagues.data[0].id) : null);
  const cal = useApi<LeagueCalendar>(leagueId ? `/leagues/${leagueId}/calendar` : null);
  const [showAll, setShowAll] = useState(false);

  function refresh() {
    void leagues.reload();
    void cal.reload();
  }

  const gws = cal.data?.gameweeks ?? [];
  const inLeague = gws.filter((g) => g.inLeague);
  // Saison lancée : uniquement les journées de la ligue (sauf « tout voir ») ; sinon tout le Top 14.
  const shown = inLeague.length && !showAll ? inLeague : gws;

  return (
    <Screen refreshing={leagues.loading || cal.loading} onRefresh={refresh}>
      <Stack.Screen options={{ headerRight: () => <HelpButton screen="calendar" /> }} />
      <OfflineBanner since={cal.offlineSince ?? leagues.offlineSince} />
      {leagues.loading && !leagues.data ? <Loading /> : null}
      <ErrorText>{leagues.error ?? cal.error}</ErrorText>
      {leagues.data && leagues.data.length === 0 ? (
        <Card>
          <P style={{ marginBottom: 0 }}>Rejoins ou crée une ligue pour voir ton calendrier de duels.</P>
        </Card>
      ) : null}
      {leagues.data && leagues.data.length > 1 && leagueId ? (
        <Segmented<string> value={leagueId} onChange={setPicked} options={leagues.data.map((l) => ({ value: String(l.id), label: l.name }))} />
      ) : null}
      <View style={{ height: spacing.sm }} />
      {cal.loading && !cal.data ? <Loading /> : null}
      {cal.data && inLeague.length === 0 ? (
        <P muted>La saison de cette ligue n’a pas encore commencé : voici les journées du Top 14 programmées.</P>
      ) : null}
      {shown.map((g) => (
        <GameweekRow key={g.number} g={g} leagueId={Number(leagueId)} next={cal.data?.nextGameweek === g.number} />
      ))}
      {inLeague.length > 0 && inLeague.length < gws.length ? (
        <Pressable accessibilityRole="button" onPress={() => setShowAll((v) => !v)} style={{ padding: spacing.md }}>
          <Text style={{ color: colors.accent, textAlign: 'center', fontWeight: '700' }}>
            {showAll ? 'Seulement les journées de ma ligue' : 'Voir toutes les journées du Top 14'}
          </Text>
        </Pressable>
      ) : null}
      <View style={{ height: spacing.xl }} />
    </Screen>
  );
}

function GameweekRow({ g, leagueId, next }: { g: CalendarGameweek; leagueId: number; next: boolean }) {
  const m = g.match;
  const st = STATUS[g.status];
  const onPress = m ? () => router.push(m.played ? `/match/${leagueId}/${m.fixtureId}` : `/league/${leagueId}?tab=lineup`) : undefined;
  const resultColor = m?.result === 'W' ? colors.success : m?.result === 'L' ? colors.danger : colors.muted;
  return (
    <Pressable accessibilityRole={m ? 'button' : undefined} disabled={!m} onPress={onPress}>
      <Card style={{ padding: spacing.md, borderColor: next ? colors.accent : colors.border }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: fs(15), flex: 1 }}>
            {next ? '👉 ' : ''}
            {g.label || `Journée ${g.number}`}
          </Text>
          <Badge label={st.label} color={st.color} />
        </Row>
        <Text style={{ color: colors.muted, fontSize: fs(12), marginTop: 2 }}>1er coup d’envoi : {formatDate(g.firstKickoff)}</Text>
        {m ? (
          <Row style={{ marginTop: spacing.sm, justifyContent: 'space-between' }}>
            <Text style={{ color: colors.text, fontSize: fs(14), flex: 1 }}>
              {m.home ? '🏠' : '✈️'} contre <Text style={{ fontWeight: '700' }}>{m.opponent}</Text>
            </Text>
            {m.played ? (
              <Text style={{ color: resultColor, fontWeight: '900', fontSize: fs(16) }}>
                {m.myScore}–{m.opponentScore} {m.result === 'W' ? 'V' : m.result === 'L' ? 'D' : 'N'}
              </Text>
            ) : g.status === 'upcoming' ? (
              <Text style={{ color: m.lineupSaved ? colors.success : colors.warning, fontSize: fs(12), fontWeight: '700' }}>
                {m.lineupSaved ? '✅ compo prête' : '⚠️ compo à faire'}
              </Text>
            ) : (
              <Text style={{ color: colors.warning, fontSize: fs(12), fontWeight: '700' }}>⏳ en attente des notes</Text>
            )}
          </Row>
        ) : null}
      </Card>
    </Pressable>
  );
}
