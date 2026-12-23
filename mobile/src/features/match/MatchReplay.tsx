// Rediffusion animée d'un match : tableau d'affichage, ballon qui voyage sur le terrain, actions minute par minute.
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Platform, Text, View } from 'react-native';
import { Button, Card, FadeIn, haptic, Row } from '../../components/ui';
import { alpha, colors, fonts, fs, radius, spacing, useDisplaySettings } from '../../lib/theme';
import type { MatchResult } from '../../lib/types-play';
import { type MatchEvent, matchTimeline } from './timeline';

export interface ReplayTeam {
  name: string;
  emoji?: string;
  color: string;
}

type State = 'ready' | 'playing' | 'done';

const NATIVE = Platform.OS !== 'web';
const TICK = 100;
/** Minutes de jeu par tic : 80 minutes tiennent en un quart de minute environ, hors temps forts. */
const STEP = 0.75;

export function MatchReplay({
  result,
  seed,
  home,
  away,
  autoPlay,
  onEnd,
}: {
  result: MatchResult;
  /** Même graine = même film. */
  seed: number;
  home: ReplayTeam;
  away: ReplayTeam;
  autoPlay?: boolean;
  onEnd?: () => void;
}) {
  const { reduceMotion } = useDisplaySettings();
  const events = useMemo(() => matchTimeline(result, seed), [result, seed]);
  const [state, setState] = useState<State>(autoPlay ? (reduceMotion ? 'done' : 'playing') : 'ready');
  const [minute, setMinute] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [flash, setFlash] = useState<MatchEvent | null>(null);
  const [ball] = useState(() => new Animated.Value(0.5));
  const [hop] = useState(() => new Animated.Value(0));
  const [pop] = useState(() => new Animated.Value(0));

  const finish = useCallback(() => {
    setMinute(80);
    setFlash(null);
    setState('done');
    onEnd?.();
  }, [onEnd]);

  useEffect(() => {
    if (state !== 'playing') return;
    let at = 0;
    let holdUntil = Date.now() + 500;
    let wander = 0;
    const move = (to: number, ms: number) => {
      Animated.timing(ball, { toValue: to, duration: ms, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }).start();
      hop.setValue(0);
      Animated.timing(hop, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: NATIVE }).start();
    };
    const t = setInterval(() => {
      const now = Date.now();
      if (now < holdUntil) return;
      const next = Math.min(80, at + STEP * speed);
      const hit = events.find((e) => e.minute > at && e.minute <= next);
      at = hit ? hit.minute : next;
      setMinute(at);
      if (hit) {
        const big = hit.points >= 5;
        if (hit.points) {
          haptic();
          move(hit.side === 'home' ? (big ? 0.95 : 0.82) : big ? 0.05 : 0.18, 260);
          pop.setValue(0);
          Animated.spring(pop, { toValue: 1, friction: 5, tension: 120, useNativeDriver: NATIVE }).start();
        }
        setFlash(hit);
        holdUntil = now + (hit.kind === 'end' ? 0 : big ? 1000 : hit.points ? 620 : 480) / speed;
        if (hit.kind === 'end') finish();
      } else if (now > wander) {
        wander = now + 900 / speed;
        setFlash(null);
        move(0.25 + Math.random() * 0.5, 800 / speed);
      }
    }, TICK);
    return () => clearInterval(t);
  }, [state, speed, events, ball, hop, pop, finish]);

  function start() {
    if (reduceMotion) {
      finish();
      return;
    }
    ball.setValue(0.5);
    setMinute(0);
    setFlash(null);
    setState('playing');
  }

  const shown = state === 'ready' ? [] : events.filter((e) => e.minute <= minute);
  const [h, a] = state === 'done' ? [result.home.score, result.away.score] : (shown.at(-1)?.score ?? [0, 0]);
  const [width, setWidth] = useState(0);

  if (state === 'ready') {
    return <Button title="▶️ Revivre le film du match" variant="secondary" onPress={start} />;
  }
  const lines = [...shown].reverse();
  return (
    <Card strong style={{ padding: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Team team={home} lead={h > a} />
        <View style={{ alignItems: 'center', minWidth: 118 }}>
          <Animated.View style={{ transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] }) }] }}>
            <Text style={{ color: colors.text, fontSize: 38, fontWeight: '900', letterSpacing: -1, fontVariant: ['tabular-nums'], fontFamily: fonts.family }}>
              {h} – {a}
            </Text>
          </Animated.View>
          <View style={{ backgroundColor: state === 'done' ? 'rgba(255,240,220,0.1)' : alpha(colors.danger, 0.85), borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 }}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: fs(12), fontVariant: ['tabular-nums'] }}>{state === 'done' ? 'Terminé' : `${Math.floor(minute)}′`}</Text>
          </View>
        </View>
        <Team team={away} lead={a > h} />
      </View>

      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ height: 124, borderRadius: radius.md, overflow: 'hidden', marginTop: spacing.md, borderWidth: 1, borderColor: 'rgba(255,247,234,0.25)' }}
      >
        <LinearGradient colors={['#2a8a52', '#185c37']} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
        {Array.from({ length: 5 }, (_, i) => (
          <View key={i} style={{ position: 'absolute', top: 0, bottom: 0, left: `${i * 20 + 10}%`, width: '10%', backgroundColor: 'rgba(255,255,255,0.05)' }} />
        ))}
        <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '10%', backgroundColor: alpha(home.color, 0.5) }} />
        <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '10%', backgroundColor: alpha(away.color, 0.5) }} />
        {[10, 30, 50, 70, 90].map((x) => (
          <View key={x} style={{ position: 'absolute', top: 0, bottom: 0, left: `${x}%`, width: x === 50 || x === 10 || x === 90 ? 2 : 1, backgroundColor: 'rgba(255,255,255,0.45)' }} />
        ))}
        {width ? (
          <Animated.Text
            style={{
              position: 'absolute',
              top: 48,
              left: -14,
              fontSize: 26,
              transform: [
                { translateX: ball.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) },
                { translateY: hop.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -26, 0] }) },
                { rotate: hop.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
              ],
            }}
          >
            🏉
          </Animated.Text>
        ) : null}
        {flash && state === 'playing' ? (
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: flash.points >= 5 ? 'rgba(10,6,4,0.45)' : 'transparent' }}>
            <Animated.View style={flash.points ? { transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] } : undefined}>
              <Text style={{ color: '#fff', fontSize: flash.points >= 5 ? 28 : 18, fontWeight: '900', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 8, fontFamily: fonts.family }}>
                {flash.emoji} {flash.title}
              </Text>
              {flash.name ? <Text numberOfLines={1} style={{ color: '#fff', fontSize: 13, fontWeight: '700', textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.9)', textShadowRadius: 6 }}>{flash.name}</Text> : null}
            </Animated.View>
          </View>
        ) : null}
      </View>

      {state === 'playing' ? (
        <Row style={{ marginTop: spacing.md, justifyContent: 'center' }}>
          <Button title={speed === 1 ? '⏩ Accélérer' : '▶️ Vitesse normale'} variant="secondary" small onPress={() => setSpeed(speed === 1 ? 3 : 1)} />
          <Button title="⏭ Résultat" variant="secondary" small onPress={finish} />
        </Row>
      ) : null}

      <View accessibilityLiveRegion="polite" style={{ marginTop: spacing.md }}>
        {lines.slice(0, state === 'playing' ? 4 : undefined).map((e) => (
          <FadeIn key={e.key}>
            <EventLine e={e} home={home} away={away} />
          </FadeIn>
        ))}
      </View>
      {state === 'done' ? (
        <>
          <Text style={{ color: colors.faint, fontSize: fs(11.5), marginTop: spacing.sm }}>Les minutes sont mises en scène par le jeu, les points viennent des vraies performances.</Text>
          {!reduceMotion ? <Button title="🔁 Revoir" variant="ghost" small onPress={start} /> : null}
        </>
      ) : null}
    </Card>
  );
}

function Team({ team, lead }: { team: ReplayTeam; lead: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: alpha(team.color, 0.35), borderWidth: 2, borderColor: team.color }}>
        <Text style={{ fontSize: 21 }}>{team.emoji ?? '🏉'}</Text>
      </View>
      <Text numberOfLines={2} style={{ color: colors.text, fontWeight: lead ? '900' : '600', fontSize: fs(13.5), textAlign: 'center' }}>
        {team.name}
      </Text>
    </View>
  );
}

function EventLine({ e, home, away }: { e: MatchEvent; home: ReplayTeam; away: ReplayTeam }) {
  if (!e.side) {
    return (
      <Text style={{ color: colors.muted, fontWeight: '800', fontSize: fs(12.5), textAlign: 'center', paddingVertical: 6 }}>
        {e.emoji} {e.title} · {e.score[0]} – {e.score[1]}
      </Text>
    );
  }
  const team = e.side === 'home' ? home : away;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }}>
      <Text style={{ width: 30, color: colors.faint, fontSize: fs(12), fontWeight: '700' }}>{e.minute ? `${e.minute}′` : ''}</Text>
      <View style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: team.color }} />
      <Text style={{ fontSize: 16 }}>{e.emoji}</Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: colors.text, fontWeight: e.points >= 5 ? '800' : '600', fontSize: fs(13.5) }}>{e.title}</Text>
        <Text numberOfLines={2} style={{ color: colors.muted, fontSize: fs(12) }}>
          {e.name} <Text style={{ color: colors.faint }}>· {team.name}</Text>
        </Text>
      </View>
      {e.points ? (
        <Text style={{ color: colors.amberSoft, fontWeight: '900', fontSize: fs(14), fontVariant: ['tabular-nums'] }}>
          {e.score[0]} – {e.score[1]}
        </Text>
      ) : null}
    </View>
  );
}
