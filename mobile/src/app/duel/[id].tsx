// Un duel express : composer son XV avec l'équipe tirée au sort, jouer sa carte, puis vivre le match.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, ErrorText, FadeIn, InfoBox, Loading, P, Row, Screen, SectionTitle } from '../../components/ui';
import { SquadBoard } from '../../features/league/SquadBoard';
import { MatchReplay } from '../../features/match/MatchReplay';
import { SheetLegend, TeamSheet } from '../../features/match/TeamSheet';
import { OUTCOME, plural } from '../../features/play/common';
import { HelpButton } from '../../features/ux';
import { api } from '../../lib/api';
import { CARD_INFO } from '../../lib/rules';
import { alpha, colors, fonts, fs, radius, spacing, useDisplaySettings } from '../../lib/theme';
import type { CardId, RosterPlayer } from '../../lib/types';
import type { DuelView, MatchResult } from '../../lib/types-play';
import { useApi } from '../../lib/useApi';

const CARDS: CardId[] = ['chistera', 'bus', 'carton_orange', 'coaching_50'];

export default function DuelScreen() {
  useDisplaySettings();
  const { id } = useLocalSearchParams<{ id: string }>();
  // Une instance par duel : « Revanche » repart d'un écran neuf.
  return <Duel key={id} id={id} />;
}

function Duel({ id }: { id: string }) {
  const { data: d, error, loading, setData } = useApi<DuelView>(`/duels/${id}`);
  const [live, setLive] = useState(false);
  return (
    <Screen>
      <Stack.Screen options={{ title: d ? `Contre ${d.opponent.name}` : 'Duel express', headerRight: () => <HelpButton screen="duel" /> }} />
      {!d && loading ? <Loading /> : null}
      <ErrorText>{error}</ErrorText>
      {d && !d.played ? (
        <Prepare
          duel={d}
          onPlayed={(next) => {
            setLive(true);
            setData(next);
          }}
        />
      ) : null}
      {d?.played ? <Played duel={d} live={live} /> : null}
    </Screen>
  );
}

function Prepare({ duel, onPlayed }: { duel: DuelView; onPlayed: (d: DuelView) => void }) {
  const roster = useMemo<RosterPlayer[]>(() => duel.squad.map((p) => ({ ...p })), [duel.squad]);
  const [slots, setSlots] = useState<Record<string, number | null>>(duel.suggestion ?? {});
  const [card, setCard] = useState<CardId | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const filled = Object.values(slots).filter(Boolean).length;

  async function play() {
    setBusy(true);
    setError(null);
    try {
      onPlayed(await api<DuelView>(`/duels/${duel.id}/jouer`, { method: 'POST', body: { slots, card } }));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      <Card strong style={{ borderColor: alpha(duel.opponent.colors[0], 0.7) }}>
        <Row style={{ gap: spacing.md }}>
          <Text style={{ fontSize: 40 }}>{duel.opponent.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.muted, fontSize: fs(12.5), fontWeight: '700' }}>TON ADVERSAIRE</Text>
            <Text style={{ color: colors.text, fontSize: fs(19), fontWeight: '800', fontFamily: fonts.family }}>{duel.opponent.name}</Text>
          </View>
          <View style={{ alignItems: 'center' }}>
            <Text style={{ color: colors.amberSoft, fontSize: fs(22), fontWeight: '900' }}>+{duel.stake}</Text>
            <Text style={{ color: colors.faint, fontSize: fs(11) }}>si tu gagnes</Text>
          </View>
        </Row>
        <P muted style={{ marginTop: spacing.sm, marginBottom: 0, fontSize: fs(13) }}>
          Voici ton groupe de {duel.squad.length} joueurs. La journée du Top 14 reste secrète : fie-toi à leur forme d’avant-match (la note) et à leur temps de jeu.
        </P>
      </Card>
      <SquadBoard roster={roster} slots={slots} onChange={setSlots} onAuto={() => setSlots(duel.suggestion ?? {})} />
      <SectionTitle>Ta carte bonus</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md }}>
        {CARDS.map((c) => {
          const on = card === c;
          return (
            <Pressable
              key={c}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${CARD_INFO[c].name} : ${CARD_INFO[c].description}`}
              onPress={() => setCard(on ? null : c)}
              style={({ pressed }) => ({
                flexGrow: 1,
                flexBasis: '46%',
                borderRadius: radius.md,
                borderWidth: 2,
                borderColor: on ? colors.accent : colors.border,
                backgroundColor: on ? alpha(colors.accent, 0.16) : colors.card,
                padding: spacing.md,
                transform: [{ scale: pressed ? 0.98 : 1 }],
              })}
            >
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: fs(14) }}>
                {CARD_INFO[c].emoji} {CARD_INFO[c].name}
              </Text>
              <Text style={{ color: colors.muted, fontSize: fs(12), marginTop: 3, lineHeight: 17 }}>{CARD_INFO[c].description}</Text>
            </Pressable>
          );
        })}
      </View>
      <P muted style={{ fontSize: fs(12.5) }}>Si l’adversaire a joué la même carte, les deux s’annulent.</P>
      <ErrorText>{error}</ErrorText>
      <Button title={filled < 11 ? `Encore ${plural(11 - filled, 'joueur')} à aligner` : '📣 Coup d’envoi !'} disabled={filled < 11} loading={busy} onPress={play} />
    </>
  );
}

/** Le meilleur du match : le plus de points, puis la meilleure note. */
function star(r: MatchResult): { side: 'home' | 'away'; slot: number } | null {
  let best: { side: 'home' | 'away'; slot: number; points: number; rating: number } | null = null;
  for (const side of ['home', 'away'] as const) {
    for (const p of r[side].players) {
      if (p.played && p.rating !== null && (!best || p.points > best.points || (p.points === best.points && p.rating > best.rating))) best = { side, slot: p.slot, points: p.points, rating: p.rating };
    }
  }
  return best;
}

function Played({ duel, live }: { duel: DuelView; live: boolean }) {
  // On garde le suspense : le résultat apparaît à la fin du film quand on vient de jouer.
  const [over, setOver] = useState(!live);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const r = duel.result;
  const o = OUTCOME[duel.outcome!];
  const best = r ? star(r) : null;

  async function again() {
    setBusy(true);
    setError(null);
    try {
      const next = await api<DuelView>('/duels', { method: 'POST', body: { level: duel.level } });
      router.replace(`/duel/${next.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <>
      {over ? (
        <FadeIn>
          <Card strong style={{ alignItems: 'center', borderColor: alpha(o.color, 0.7) }}>
            <Text style={{ fontSize: 44 }}>{o.emoji}</Text>
            <Text style={{ color: o.color, fontSize: fs(26), fontWeight: '900', letterSpacing: -0.5, fontFamily: fonts.family }}>{o.label}</Text>
            {r ? (
              <Text style={{ color: colors.text, fontSize: fs(17), fontWeight: '800', marginTop: 2 }}>
                {r.home.score} – {r.away.score} contre {duel.opponent.name}
              </Text>
            ) : null}
            <Text style={{ color: colors.muted, fontSize: fs(13.5), marginTop: 4, textAlign: 'center' }}>
              {duel.points ? `+${plural(duel.points, 'point')} au classement du mois` : duel.ranked === false ? 'Au-delà de 10 duels par jour, on joue pour la gloire' : 'Pas de point cette fois'} · c’était la J{duel.gameweek}
            </Text>
          </Card>
        </FadeIn>
      ) : null}
      {r ? (
        <View style={{ marginBottom: spacing.md }}>
          <MatchReplay result={r} seed={duel.id} autoPlay={live} home={{ name: 'Ton XV', emoji: '🛡️', color: '#f5a524' }} away={{ name: duel.opponent.name, emoji: duel.opponent.emoji, color: duel.opponent.colors[0] }} onEnd={() => setOver(true)} />
        </View>
      ) : (
        <InfoBox>La feuille de ce vieux duel n’est plus gardée (on garde les 30 dernières).</InfoBox>
      )}
      <ErrorText>{error}</ErrorText>
      {over ? (
        <>
          <Row style={{ marginBottom: spacing.md }}>
            <Button title="⚔️ Encore un !" onPress={again} loading={busy} style={{ flex: 1 }} />
            <Button title="Retour" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/duel'))} />
          </Row>
          {r ? (
            <FadeIn delay={120}>
              <TeamSheet title="Ton XV" team={r.home} starSlot={best?.side === 'home' ? best.slot : null} />
              <TeamSheet title={duel.opponent.name} team={r.away} starSlot={best?.side === 'away' ? best.slot : null} />
              <SheetLegend league />
            </FadeIn>
          ) : null}
        </>
      ) : null}
    </>
  );
}
