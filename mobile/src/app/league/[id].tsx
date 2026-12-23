// Écran d'une ligue, avec ses onglets.
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Platform, Text, useWindowDimensions, View } from 'react-native';
import { TeamBadge, useTeamIdentities } from '../../components/TeamBadge';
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
import { ordinal } from '../../features/play/common';
import { colors, fonts, glass, radius, spacing } from '../../lib/theme';
import type { LeagueDetail } from '../../lib/types';
import { useApi } from '../../lib/useApi';
import { useSession } from '../../lib/session';
import { HelpButton, InviteButton, OfflineBanner } from '../../features/ux';

const TABS = ['standings', 'mercato', 'lineup', 'fixtures', 'stats', 'chat', 'team'] as const;
type Tab = (typeof TABS)[number];

export default function LeagueScreen() {
  const { id, tab: initialTab } = useLocalSearchParams<{ id: string; tab?: string }>();
  const leagueId = Number(id);
  const { serverUrl } = useSession();
  const detail = useApi<LeagueDetail>(`/leagues/${leagueId}`);
  const looks = useTeamIdentities(leagueId);
  // ?tab=chat : ouverture depuis une notification du Comptoir.
  const [tab, setTab] = useState<Tab | null>(TABS.find((t) => t === initialTab) ?? null);

  const [seen, setSeenState] = useState<number | null>(null);
  const refreshSeen = useCallback(() => void getSeen(leagueId).then(setSeenState), [leagueId]);
  useEffect(refreshSeen, [refreshSeen]);

  const d = detail.data;
  const { width } = useWindowDimensions();
  const inviting = !!d && d.league.status === 'mercato' && d.members.length < d.league.max_members;
  const unread = d && seen !== null && d.lastMessageId > seen && tab !== 'chat';
  const place = d ? d.standings.findIndex((s) => s.member_id === d.me.id) : -1;
  const started = d?.standings.some((s) => s.played > 0);
  const current: Tab = tab ?? (d?.league.status === 'mercato' ? 'mercato' : 'standings');

  return (
    <Screen refreshing={detail.loading} onRefresh={detail.reload}>
      <Stack.Screen
        options={{
          title: d?.league.name ?? 'Ligue',
          headerTitleStyle: { fontWeight: '700', color: colors.text, fontFamily: fonts.family, ...(Platform.OS === 'web' ? { maxWidth: width - (inviting ? 184 : 142) } : null) },
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              {d && inviting ? (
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
            <TeamBadge team={looks.byMember.get(d.me.id) ?? { team_name: d.me.team_name }} size={50} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={2} style={{ color: colors.text, fontSize: 19, lineHeight: 23, fontWeight: '900', letterSpacing: -0.3 }}>
                {d.me.team_name}
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 5 }}>
                <Badge label={STATUS_LABEL[d.league.status].label} color={STATUS_LABEL[d.league.status].color} />
                <Text style={{ color: colors.muted, fontSize: 13 }}>
                  {started && place >= 0 ? `${ordinal(place + 1)} sur ${d.standings.length}` : `${d.members.length} équipe${d.members.length > 1 ? 's' : ''}`}
                  {d.nextGameweek ? ` · J${d.nextGameweek.number}` : ''}
                </Text>
              </View>
            </View>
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
