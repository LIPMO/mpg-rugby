// Écran d'une ligue, avec ses onglets.
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { LeagueEmblem } from '../../components/LeagueEmblem';
import { Badge, ErrorText, Loading, Screen, Segmented } from '../../components/ui';
import { ChatTab } from '../../features/league/ChatTab';
import { FixturesTab } from '../../features/league/FixturesTab';
import { LineupTab } from '../../features/league/LineupTab';
import { MercatoTab } from '../../features/league/MercatoTab';
import { StandingsTab } from '../../features/league/StandingsTab';
import { StatsTab } from '../../features/stats/StatsTab';
import { TeamTab } from '../../features/league/TeamTab';
import { getSeen } from '../../lib/seen';
import { STATUS_LABEL } from '../../lib/rules';
import { colors, glass, radius, spacing } from '../../lib/theme';
import type { LeagueDetail } from '../../lib/types';
import { useApi } from '../../lib/useApi';
import { useSession } from '../../lib/session';
import { HelpButton, InviteButton, OfflineBanner } from '../../features/ux';

type Tab = 'standings' | 'mercato' | 'lineup' | 'fixtures' | 'chat' | 'team' | 'stats';

export default function LeagueScreen() {
  const { id, tab: initialTab } = useLocalSearchParams<{ id: string; tab?: Tab }>();
  const leagueId = Number(id);
  const { serverUrl } = useSession();
  const detail = useApi<LeagueDetail>(`/leagues/${leagueId}`);
  // ?tab=chat : ouverture depuis une notification du Comptoir.
  const [tab, setTab] = useState<Tab | null>(initialTab ?? null);

  const [seen, setSeenState] = useState<number | null>(null);
  const refreshSeen = useCallback(() => void getSeen(leagueId).then(setSeenState), [leagueId]);
  useEffect(refreshSeen, [refreshSeen]);

  const d = detail.data;
  const unread = d && seen !== null && d.lastMessageId > seen && tab !== 'chat';
  const current: Tab = tab ?? (d?.league.status === 'mercato' ? 'mercato' : 'standings');

  return (
    <Screen refreshing={detail.loading} onRefresh={detail.reload}>
      <Stack.Screen
        options={{
          title: d?.league.name ?? 'Ligue',
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {d && d.league.status === 'mercato' && d.members.length < d.league.max_members ? (
                <InviteButton leagueName={d.league.name} code={d.league.invite_code} serverUrl={serverUrl} />
              ) : null}
              <HelpButton screen="league" />
            </View>
          ),
        }}
      />
      {!d && detail.loading ? <Loading /> : null}
      <ErrorText>{detail.error}</ErrorText>
      <OfflineBanner since={detail.offlineSince} />
      {d ? (
        <>
          <View style={[glass(true), { flexDirection: 'row', alignItems: 'center', gap: spacing.md, borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md }]}>
            <LeagueEmblem name={d.league.name} size={52} />
            <View style={{ flex: 1 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 20, fontWeight: '900', letterSpacing: -0.3 }}>
                {d.league.name}
              </Text>
              <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13, marginTop: 2 }}>
                {d.me.team_name} · {d.members.length}/{d.league.max_members} managers
                {d.nextGameweek ? ` · J${d.nextGameweek.number}` : ''}
              </Text>
            </View>
            <Badge label={STATUS_LABEL[d.league.status].label} color={STATUS_LABEL[d.league.status].color} />
          </View>
          <Segmented<Tab>
            value={current}
            onChange={setTab}
            options={[
              { value: 'standings', label: '🏆 Classement' },
              { value: 'mercato', label: '💰 Mercato' },
              { value: 'lineup', label: '📋 Compo' },
              { value: 'fixtures', label: '🏉 Matchs' },
              { value: 'stats', label: '📊 Stats' },
              { value: 'chat', label: unread ? '🍺 Comptoir •' : '🍺 Comptoir' },
              { value: 'team', label: '👥 Ligue' },
            ]}
          />
          <View style={{ height: spacing.md }} />
          {current === 'standings' && <StandingsTab detail={d} reload={detail.reload} />}
          {current === 'mercato' && <MercatoTab detail={d} reload={detail.reload} />}
          {current === 'lineup' && <LineupTab detail={d} />}
          {current === 'fixtures' && <FixturesTab detail={d} />}
          {current === 'stats' && <StatsTab detail={d} reload={detail.reload} />}
          {current === 'chat' && <ChatTab detail={d} onSeen={refreshSeen} />}
          {current === 'team' && <TeamTab detail={d} reload={detail.reload} />}
        </>
      ) : null}
    </Screen>
  );
}
