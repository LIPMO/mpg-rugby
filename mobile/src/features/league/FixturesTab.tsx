// Calendrier de la ligue : la journée en cours d'abord, puis les résultats et la suite.
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { TeamBadge, useTeamIdentities } from '../../components/TeamBadge';
import { Badge, Card, ErrorText, InfoBox, Loading, SectionTitle } from '../../components/ui';
import { formatDate } from '../../lib/rules';
import { alpha, colors, fs, radius, spacing } from '../../lib/theme';
import type { Fixture, LeagueDetail } from '../../lib/types';
import { useApi } from '../../lib/useApi';
import { Chip } from '../play/common';

interface Round {
  number: number;
  gameweek: number;
  kickoff: string;
  list: Fixture[];
  state: 'played' | 'live' | 'upcoming';
}

function byRound(fixtures: Fixture[], now: number): Round[] {
  const rounds = new Map<number, Fixture[]>();
  for (const f of fixtures) rounds.set(f.round, [...(rounds.get(f.round) ?? []), f]);
  return [...rounds.entries()]
    .sort(([a], [b]) => a - b)
    .map(([number, list]) => ({
      number,
      gameweek: list[0].gameweek,
      kickoff: list[0].first_kickoff,
      list,
      state: list.every((f) => f.status === 'played') ? 'played' : new Date(list[0].first_kickoff).getTime() <= now ? 'live' : 'upcoming',
    }));
}

export function FixturesTab({ detail }: { detail: LeagueDetail }) {
  const leagueId = detail.league.id;
  const fixtures = useApi<Fixture[]>(detail.league.status === 'mercato' ? null : `/leagues/${leagueId}/fixtures`);
  const looks = useTeamIdentities(detail.league.status === 'mercato' ? null : leagueId);
  const [mine, setMine] = useState(false);
  const [now] = useState(() => Date.now());
  if (detail.league.status === 'mercato') return <InfoBox tone="warning">Le calendrier des duels sera créé au lancement de la saison.</InfoBox>;
  if (!fixtures.data) return fixtures.loading ? <Loading /> : <ErrorText>{fixtures.error}</ErrorText>;

  const isMine = (f: Fixture) => f.home_member_id === detail.me.id || f.away_member_id === detail.me.id;
  const rounds = byRound(mine ? fixtures.data.filter(isMine) : fixtures.data, now);
  const current = rounds.filter((r) => r.state === 'live');
  const upcoming = rounds.filter((r) => r.state === 'upcoming');
  const played = rounds.filter((r) => r.state === 'played').reverse();
  if (!current.length && upcoming.length) current.push(upcoming.shift()!);

  const card = (r: Round, strong = false) => (
    <Card key={r.number} strong={strong} style={{ padding: spacing.md, borderColor: r.state === 'live' ? alpha('#ef4444', 0.5) : undefined }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs }}>
        <Text style={{ flex: 1, color: colors.accent, fontWeight: '800', fontSize: fs(14) }}>
          Journée {r.number}
          <Text style={{ color: colors.muted, fontWeight: '600', fontSize: fs(12.5) }}>
            {' '}
            · Top 14 J{r.gameweek} · {formatDate(r.kickoff)}
          </Text>
        </Text>
        {r.state === 'live' ? <Badge label="● En direct" color="#ef4444" /> : null}
      </View>
      {r.list.map((f) => (
        <Line key={f.id} f={f} leagueId={leagueId} myId={detail.me.id} mine={isMine(f)} live={r.state === 'live'} looks={looks.byMember} />
      ))}
    </Card>
  );

  return (
    <View>
      {detail.members.length > 2 ? (
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md }}>
          <Chip label="Toute la ligue" on={!mine} onPress={() => setMine(false)} />
          <Chip label="Mes duels" on={mine} onPress={() => setMine(true)} />
        </View>
      ) : null}
      {current.map((r) => card(r, true))}
      {upcoming.length ? <SectionTitle>À venir</SectionTitle> : null}
      {upcoming.map((r) => card(r))}
      {played.length ? <SectionTitle>Résultats</SectionTitle> : null}
      {played.map((r) => card(r))}
    </View>
  );
}

function Line({ f, leagueId, myId, mine, live, looks }: { f: Fixture; leagueId: number; myId: number; mine: boolean; live: boolean; looks: ReturnType<typeof useTeamIdentities>['byMember'] }) {
  const played = f.status === 'played';
  const [me, them] = f.home_member_id === myId ? [f.home_score, f.away_score] : [f.away_score, f.home_score];
  const outcome = played && mine ? Math.sign(me! - them!) : null;
  const tone = outcome === 1 ? '#4ade80' : outcome === -1 ? '#ef4444' : outcome === 0 ? '#fbbf24' : colors.text;
  const side = (id: number | null, name: string, right: boolean) => (
    <View style={{ flex: 1, minWidth: 0, flexDirection: right ? 'row' : 'row-reverse', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
      <Text numberOfLines={2} style={{ flexShrink: 1, color: colors.text, fontWeight: id === myId ? '900' : '600', fontSize: fs(13), textAlign: right ? 'right' : 'left' }}>
        {name}
      </Text>
      <TeamBadge team={(id !== null && looks.get(id)) || { team_name: name }} size={26} />
    </View>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${f.home_team} contre ${f.away_team}${played ? `, ${f.home_score} à ${f.away_score}` : ''}`}
      onPress={() => router.push(`/match/${leagueId}/${f.id}`)}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingHorizontal: 4, borderTopWidth: 1, borderColor: colors.border, borderRadius: mine ? radius.sm : 0, backgroundColor: mine ? alpha(colors.accent, 0.1) : 'transparent', opacity: pressed ? 0.7 : 1 })}
    >
      {side(f.home_member_id, f.home_team, true)}
      <Text style={{ width: played ? 72 : live ? 62 : 34, textAlign: 'center', color: played ? tone : live ? '#ff8a80' : colors.faint, fontWeight: '900', fontSize: fs(played ? 16 : 13), fontVariant: ['tabular-nums'] }}>
        {played ? `${f.home_score} – ${f.away_score}` : live ? 'direct ›' : 'vs'}
      </Text>
      {side(f.away_member_id, f.away_team, false)}
    </Pressable>
  );
}
