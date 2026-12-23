// Feuille de match détaillée
import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, ErrorText, H2, InfoBox, Loading, P, Row, Screen } from '../../../components/ui';
import { HeadToHeadCard } from '../../../features/league/HeadToHeadCard';
import { api } from '../../../lib/api';
import { CARD_INFO, formatDate, ratingColor, SLOT_NAMES } from '../../../lib/rules';
import { colors, radius, spacing } from '../../../lib/theme';
import type { FixtureDetail, TeamResult } from '../../../lib/types';
import { type FixtureExtras, type MatchStory, type Reaction, REACTIONS, type Reactions, type Side } from '../../../lib/types-matchs';
import { useApi } from '../../../lib/useApi';

export default function MatchScreen() {
  const { leagueId, fixtureId } = useLocalSearchParams<{ leagueId: string; fixtureId: string }>();
  const { data, error, loading, reload } = useApi<FixtureDetail>(`/leagues/${leagueId}/fixtures/${fixtureId}`);
  const extras = useApi<FixtureExtras>(`/leagues/${leagueId}/fixtures/${fixtureId}/extras`);
  const ex = extras.data;
  const story = ex?.story ?? null;

  return (
    <Screen
      refreshing={loading || extras.loading}
      onRefresh={() => {
        void reload();
        void extras.reload();
      }}
    >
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
          {ex?.lineupStatus && !data.revealed ? (
            <Card style={{ padding: spacing.md }}>
              <Text style={{ color: colors.accent, fontWeight: '800', marginBottom: spacing.xs }}>📋 Les compos</Text>
              {(['home', 'away'] as const).map((side) => (
                <Row key={side} style={{ paddingVertical: 4 }}>
                  <Text style={{ flex: 1, color: colors.text }} numberOfLines={1}>{data[side].team}</Text>
                  <Text style={{ color: ex.lineupStatus![side] ? colors.success : colors.muted, fontWeight: '700' }}>
                    {ex.lineupStatus![side] ? 'enregistrée ✓' : 'pas encore ⏳'}
                  </Text>
                </Row>
              ))}
            </Card>
          ) : null}
          {story?.motm ? <MotmCard motm={story.motm} team={data[story.motm.side].team} leagueId={leagueId} /> : null}
          {ex?.reactions ? <ReactionsBar leagueId={leagueId} fixtureId={fixtureId} reactions={ex.reactions} onChange={(r) => extras.setData({ ...ex, reactions: r })} /> : null}
          {data.revealed && data.status !== 'played' ? <InfoBox tone="warning">Match en cours : le résultat tombe tout seul 3 h après le dernier match du Top 14.</InfoBox> : null}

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

          {story ? <StoryCard story={story} teams={{ home: data.home.team, away: data.away.team }} /> : null}

          {data.result ? (
            <>
              <TeamSheet title={data.home.team} team={data.result.home} leagueId={leagueId} motmSlot={story?.motm?.side === 'home' ? story.motm.slot : null} />
              <TeamSheet title={data.away.team} team={data.result.away} leagueId={leagueId} motmSlot={story?.motm?.side === 'away' ? story.motm.slot : null} />
              <P muted style={{ fontSize: 12 }}>
                🟢 essai réel • ✨ essai virtuel (note ≥ 7,5 et supérieure à la moyenne défensive adverse) • 🔄 remplaçant entré automatiquement • 🟧 carton orange • ×2 chistera • ⭐ homme du match. Notes estimées par le jeu d’après les vrais scores.
              </P>
            </>
          ) : null}

          {ex?.headToHead ? <HeadToHeadCard h2h={ex.headToHead} leagueId={leagueId} title={`🆚 Face-à-face ${ex.headToHead.team} – ${ex.headToHead.opponent}`} /> : null}
        </>
      ) : null}
    </Screen>
  );
}

function TeamSheet({ title, team, leagueId, motmSlot }: { title: string; team: TeamResult; leagueId: string; motmSlot: number | null }) {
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
        <Pressable
          key={p.slot}
          disabled={!p.playerId}
          onPress={() => router.push(`/player/${leagueId}/${p.playerId}`)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingVertical: 6,
            borderTopWidth: 1,
            borderColor: colors.border,
            backgroundColor: p.slot === motmSlot ? 'rgba(245,197,81,0.12)' : 'transparent',
          }}
        >
          <Text style={{ width: 26, color: colors.muted, fontWeight: '700' }}>{p.slot}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: p.played ? colors.text : colors.faint }}>
              {p.substitute ? '🔄 ' : ''}
              {p.name}
              {p.cartonOrange ? ' 🟧' : ''}
              {p.slot === motmSlot ? ' ⭐' : ''}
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
        </Pressable>
      ))}
    </Card>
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
          {team} • n°{motm.slot} • {motm.points} pts{motm.rating !== null ? ` • note ${String(motm.rating).replace('.', ',')}` : ''}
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
        <Text style={{ color: colors.text, fontSize: 13 }}>{text}</Text>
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
