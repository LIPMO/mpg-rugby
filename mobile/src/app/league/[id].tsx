// Écran d'une ligue, avec ses onglets.
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { ErrorText, Loading, Screen, Segmented } from '../../components/ui';
import { ChatTab } from '../../features/league/ChatTab';
import { FixturesTab } from '../../features/league/FixturesTab';
import { LineupTab } from '../../features/league/LineupTab';
import { MercatoTab } from '../../features/league/MercatoTab';
import { StandingsTab } from '../../features/league/StandingsTab';
import { StatsTab } from '../../features/stats/StatsTab';
import { TeamTab } from '../../features/league/TeamTab';
import { getSeen } from '../../lib/seen';
import { spacing } from '../../lib/theme';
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
