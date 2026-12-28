// Feuille de match d'une ligue : avant (compos secrètes), pendant (score provisoire), après (film, feuille, réactions).
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { type BadgeLook, TeamBadge, useTeamIdentities } from '../../../components/TeamBadge';
import { Card, ErrorText, H2, InfoBox, Loading, P, Row, Screen } from '../../../components/ui';
import { HeadToHeadCard } from '../../../features/league/HeadToHeadCard';
import { MatchReplay } from '../../../features/match/MatchReplay';
import { SheetLegend, TeamSheet } from '../../../features/match/TeamSheet';
import { api } from '../../../lib/api';
import { CARD_INFO, formatDate } from '../../../lib/rules';
import { alpha, colors, fonts, fs, radius, spacing, useDisplaySettings } from '../../../lib/theme';
import { typo } from '../../../lib/typo';
import type { FixtureDetail } from '../../../lib/types';
import { type FixtureExtras, type MatchStory, type Reaction, REACTIONS, type Reactions, type Side } from '../../../lib/types-matchs';
import { useApi } from '../../../lib/useApi';
import { usePolling } from '../../../lib/usePolling';

const SIDES = ['home', 'away'] as const;

export default function MatchScreen() {
  const { leagueId, fixtureId } = useLocalSearchParams<{ leagueId: string; fixtureId: string }>();
  useDisplaySettings();
  const { data, error, loading, reload } = useApi<FixtureDetail>(`/leagues/${leagueId}/fixtures/${fixtureId}`);
  const extras = useApi<FixtureExtras>(`/leagues/${leagueId}/fixtures/${fixtureId}/extras`);
  const looks = useTeamIdentities(Number(leagueId));
  const ex = extras.data;
  const story = ex?.story ?? null;
  const live = data?.status === 'scheduled' ? (data.live ?? null) : null;
  usePolling(() => void reload(), 30_000, !!data?.revealed && data.status !== 'played');

  const look = (side: Side): BadgeLook => (data && looks.byMember.get(data[side].member_id ?? -1)) || { team_name: data?.[side].team };
  const replayTeam = (side: Side, color: string) => ({ name: data![side].team, emoji: look(side).badge_emoji ?? '🏉', color: look(side).badge_color1 ?? color });
  const star = (side: Side) => (story?.motm?.side === side ? story.motm.slot : null);

  return (
    <Screen
      refreshing={loading && !!data}
      onRefresh={() => {
        void reload();
        void extras.reload();
      }}
    >
      {!data && loading ? <Loading /> : null}
      <ErrorText>{error}</ErrorText>
      {data ? (
        <>
          <Scoreboard data={data} looks={{ home: look('home'), away: look('away') }} />

          {!data.revealed ? <InfoBox>🤫 Compos et cartes sont révélées au coup d’envoi, {formatDate(data.first_kickoff)}.</InfoBox> : null}
          {ex?.lineupStatus && !data.revealed ? (
            <Card style={{ padding: spacing.md }}>
              <Text style={{ color: colors.accent, fontWeight: '800', marginBottom: spacing.xs }}>📋 Les compos</Text>
              {SIDES.map((side) => (
                <Row key={side} style={{ paddingVertical: 4 }}>
                  <Text style={{ flex: 1, color: colors.text }} numberOfLines={1}>
                    {data[side].team}
                  </Text>
                  <Text style={{ color: ex.lineupStatus![side] ? colors.success : colors.muted, fontWeight: '700' }}>{ex.lineupStatus![side] ? 'enregistrée ✓' : 'pas encore ⏳'}</Text>
                </Row>
              ))}
            </Card>
          ) : null}

          {data.result ? (
            <View style={{ marginBottom: spacing.md }}>
              <MatchReplay result={data.result} seed={data.id} home={replayTeam('home', '#f5a524')} away={replayTeam('away', '#7dd3fc')} />
            </View>
          ) : null}
          {story?.motm ? <MotmCard motm={story.motm} team={data[story.motm.side].team} leagueId={leagueId} /> : null}
          {ex?.reactions ? <ReactionsBar leagueId={leagueId} fixtureId={fixtureId} reactions={ex.reactions} onChange={(r) => extras.setData({ ...ex, reactions: r })} /> : null}

          {live ? (
            <>
              <InfoBox tone="warning">Score provisoire : il bouge à la fin de chaque match du Top 14. Le résultat définitif tombe après la dernière affiche.</InfoBox>
              {SIDES.map((side) => (
                <TeamSheet key={side} title={data[side].team} team={live[side]} leagueId={leagueId} />
              ))}
              <SheetLegend />
            </>
          ) : data.preview && data.status !== 'played' ? (
            SIDES.map((side) => {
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
          ) : null}

          {story ? <StoryCard story={story} teams={{ home: data.home.team, away: data.away.team }} /> : null}
          {data.result ? (
            <>
              {SIDES.map((side) => (
                <TeamSheet key={side} title={data[side].team} team={data.result![side]} leagueId={leagueId} starSlot={star(side)} bonuses={data.result!.bonuses[side]} />
              ))}
              <SheetLegend league />
            </>
          ) : null}

          {ex?.headToHead ? <HeadToHeadCard h2h={ex.headToHead} leagueId={leagueId} title={`🆚 Face-à-face ${ex.headToHead.team} – ${ex.headToHead.opponent}`} /> : null}
        </>
      ) : null}
    </Screen>
  );
}

/** Tableau d'affichage : écussons, score (définitif ou provisoire) et points gagnés. */
function Scoreboard({ data, looks }: { data: FixtureDetail; looks: Record<Side, BadgeLook> }) {
  const live = data.status === 'scheduled' ? data.live : null;
  const score = data.status === 'played' ? { home: data.home.score, away: data.away.score } : live ? { home: live.home.score, away: live.away.score } : null;
  const state = data.status === 'played' ? 'Terminé' : data.revealed ? '● En direct' : formatDate(data.first_kickoff);
  return (
    <Card strong style={{ borderColor: live ? alpha('#ef4444', 0.5) : colors.borderStrong }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Voir les matchs du Top 14 de la journée ${data.gameweek}`} onPress={() => router.push(`/top14?round=${data.gameweek}`)}>
        <Text style={{ color: colors.muted, textAlign: 'center', fontSize: fs(12.5) }}>
          Journée {data.round} de la ligue · <Text style={{ color: colors.accent, fontWeight: '700' }}>Top 14 J{data.gameweek} ›</Text>
        </Text>
      </Pressable>
      <View style={{ alignSelf: 'center', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 3, marginTop: 7, backgroundColor: live || (data.revealed && data.status !== 'played') ? alpha('#ef4444', 0.85) : 'rgba(255,240,220,0.1)' }}>
        <Text style={{ color: '#fff', fontWeight: '800', fontSize: fs(12) }}>{state}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.md }}>
        <Team side="home" data={data} look={looks.home} />
        <View style={{ alignItems: 'center', minWidth: score ? 108 : 44 }}>
          <Text accessibilityLabel={score ? `${score.home} à ${score.away}` : 'Pas encore joué'} style={{ color: colors.text, fontSize: score ? 40 : 28, lineHeight: 48, fontWeight: '900', letterSpacing: -1, fontVariant: ['tabular-nums'], fontFamily: fonts.family }}>
            {score ? `${score.home} – ${score.away}` : 'vs'}
          </Text>
        </View>
        <Team side="away" data={data} look={looks.away} />
      </View>
      {live ? (
        <Text style={{ color: colors.muted, textAlign: 'center', fontSize: fs(12.5), marginTop: spacing.md }}>
          {live.finished}/{live.total} matchs du Top 14 joués
        </Text>
      ) : null}
    </Card>
  );
}

function Team({ side, data, look }: { side: Side; data: FixtureDetail; look: BadgeLook }) {
  const t = data[side];
  const gained = data.result?.[side === 'home' ? 'homeTablePoints' : 'awayTablePoints'];
  const waiting = data.status === 'scheduled' ? data.live?.waiting[side] : undefined;
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 6, minWidth: 0 }}>
      <TeamBadge team={look} size={52} />
      <Text numberOfLines={3} style={{ color: colors.text, fontWeight: '800', fontSize: fs(14.5), textAlign: 'center' }}>
        {t.team}
      </Text>
      {gained !== undefined ? <Text style={{ color: gained ? colors.success : colors.faint, fontWeight: '700', fontSize: fs(12.5) }}>+{gained} pts</Text> : null}
      {waiting !== undefined ? <Text style={{ color: colors.muted, fontSize: fs(12) }}>{waiting ? `⏳ ${waiting} à jouer` : 'tous ont joué'}</Text> : null}
    </View>
  );
}

function MotmCard({ motm, team, leagueId }: { motm: NonNullable<MatchStory['motm']>; team: string; leagueId: string }) {
  return (
    <Pressable
      disabled={!motm.playerId}
      onPress={() => router.push(`/player/${leagueId}/${motm.playerId}`)}
      accessibilityRole="button"
      accessibilityLabel={`Homme du match : ${motm.name}, ${team}`}
      style={{ borderWidth: 2, borderColor: colors.gold, backgroundColor: 'rgba(245,197,81,0.08)', borderRadius: radius.lg, padding: spacing.md, marginBottom: spacing.md, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
    >
      <Text style={{ fontSize: 34 }}>⭐</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.gold, fontWeight: '800', fontSize: 12, letterSpacing: 1 }}>HOMME DU MATCH</Text>
        <Text style={{ color: colors.text, fontWeight: '900', fontSize: 18 }} numberOfLines={1}>{motm.name}</Text>
        <Text style={{ color: colors.muted, fontSize: 13 }}>
          {team} • n°{motm.slot} • {`${motm.points}\u00a0pts`}{motm.rating !== null ? ` • note\u00a0${String(motm.rating).replace('.', ',')}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

function StoryCard({ story, teams }: { story: MatchStory; teams: Record<Side, string> }) {
  const empty = !story.substitutions.length && !story.virtualTries.length && !story.cards.length;
  if (empty) return null;
  return (
    <Card style={{ padding: spacing.md }}>
      <H2>📰 Le film du match</H2>
      {story.cards.length ? (
        <Section title="🃏 Cartes bonus">
          {story.cards.map((c) => (
            <Line key={c.side} team={teams[c.side]} emoji={c.card ? CARD_INFO[c.card].emoji : '↩️'} text={c.text} />
          ))}
        </Section>
      ) : null}
      {story.substitutions.length ? (
        <Section title="🔄 Remplacements automatiques">
          {story.substitutions.map((s) => (
            <Line key={`${s.side}-${s.slot}`} team={teams[s.side]} emoji={s.reason === 'absent' ? '🚑' : '📉'} text={`${s.in} ⬆ / ${s.out} ⬇ — ${s.text}`} />
          ))}
        </Section>
      ) : null}
      {story.virtualTries.length ? (
        <Section title="✨ Essais virtuels">
          {story.virtualTries.map((v) => (
            <Line key={`${v.side}-${v.slot}`} team={teams[v.side]} emoji="✨" text={v.text} />
          ))}
        </Section>
      ) : null}
    </Card>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ marginTop: spacing.sm }}>
      <Text style={{ color: colors.accent, fontWeight: '800', marginBottom: spacing.xs }}>{title}</Text>
      {children}
    </View>
  );
}

function Line({ team, emoji, text }: { team: string; emoji: string; text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm, paddingVertical: 5, borderTopWidth: 1, borderColor: colors.border }}>
      <Text style={{ width: 22 }}>{emoji}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.faint, fontSize: 11, fontWeight: '700' }} numberOfLines={1}>{team}</Text>
        <Text style={{ color: colors.text, fontSize: 13 }}>{typo(text)}</Text>
      </View>
    </View>
  );
}

const REACTION_LABELS: Record<Reaction, string> = { '🔥': 'Le feu', '😂': 'Mort de rire', '😱': 'Choqué', '👏': 'Bravo', '🍺': 'Ça s’arrose' };

function ReactionsBar({ leagueId, fixtureId, reactions, onChange }: { leagueId: string; fixtureId: string; reactions: Reactions; onChange: (r: Reactions) => void }) {
  const [busy, setBusy] = useState(false);
  async function react(e: Reaction) {
    if (busy) return;
    setBusy(true);
    try {
      onChange(await api<Reactions>(`/leagues/${leagueId}/fixtures/${fixtureId}/reaction`, { method: 'PUT', body: { emoji: reactions.mine === e ? null : e } }));
    } catch {
      // réseau : on laisse l'état tel quel
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md, justifyContent: 'center' }}>
      {REACTIONS.map((e) => {
        const mine = reactions.mine === e;
        return (
          <Pressable
            key={e}
            onPress={() => void react(e)}
            accessibilityRole="button"
            accessibilityLabel={`${REACTION_LABELS[e]} : ${reactions.counts[e]}${mine ? ' (ta réaction, touche pour la retirer)' : ''}`}
            accessibilityState={{ selected: mine }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 999,
              borderWidth: 2,
              borderColor: mine ? colors.accent : colors.border,
              backgroundColor: mine ? 'rgba(245,165,36,0.15)' : colors.card,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text style={{ fontSize: 18 }}>{e}</Text>
            <Text style={{ color: mine ? colors.accent : colors.muted, fontWeight: '800' }}>{reactions.counts[e]}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
