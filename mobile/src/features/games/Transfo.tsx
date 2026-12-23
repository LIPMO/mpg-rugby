// 🎯 La transformation : direction, puissance, vent. Trois ratés et c'est fini.
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { haptic } from '../../components/ui';
import { alpha, colors, fonts, radius } from '../../lib/theme';
import { between, clamp, type GameProps, instantPress, noSelect, useGameLoop, useKeys } from './engine';

type Phase = 'aim' | 'power' | 'fly' | 'result';

interface Kick {
  distance: number;
  /** Position des perches et demi-écart, dans l'unité de visée (-1 à 1). */
  posts: number;
  half: number;
  wind: number;
  lo: number;
  hi: number;
}

const LIVES = 3;
const FLIGHT = 1.05;

function makeKick(n: number): Kick {
  const hard = Math.min(1, n / 18);
  const distance = Math.round(between(22 + hard * 8, 30 + hard * 24));
  const lo = clamp(0.28 + (distance - 22) / 75, 0.28, 0.72);
  return {
    distance,
    posts: between(-0.12 - hard * 0.4, 0.12 + hard * 0.4),
    half: 0.21 * (22 / distance) ** 0.5,
    wind: n < 2 ? 0 : Math.round(between(-1, 1) * (3 + hard * 7)) / 10,
    lo,
    hi: Math.min(0.97, lo + 0.3 - hard * 0.12),
  };
}

export function Transfo({ width: W, height: H, onOver }: GameProps) {
  const [n, setN] = useState(0);
  const [kick, setKick] = useState(() => makeKick(0));
  const [phase, setPhase] = useState<Phase>('aim');
  const [score, setScore] = useState(0);
  const [misses, setMisses] = useState(0);
  const [streak, setStreak] = useState(0);
  const [message, setMessage] = useState<{ text: string; good: boolean } | null>(null);
  const [aimV] = useState(() => new Animated.Value(0));
  const [powerV] = useState(() => new Animated.Value(0));
  const [ballX] = useState(() => new Animated.Value(0));
  const [ballY] = useState(() => new Animated.Value(0));
  const [ballS] = useState(() => new Animated.Value(1));
  const [spin] = useState(() => new Animated.Value(0));
  const g = useRef({ t: 0, aim: 0, power: 0, fly: 0, end: 0, hold: 0, over: false });

  const hard = Math.min(1, n / 22);
  const reach = W * 0.42;
  const ground = H * 0.88;
  const barY = H * 0.43;
  const size = 28 / kick.distance;
  const postH = H * 0.3 * clamp(size, 0.62, 1);
  const short = (p: number) => p < kick.lo;

  function land() {
    const s = g.current;
    const off = Math.abs(s.end - kick.posts);
    const good = !short(s.power) && off < kick.half * 0.96;
    const centre = good && off < kick.half * 0.34;
    haptic();
    if (good) {
      setScore((v) => v + (centre ? 3 : 2));
      setStreak((v) => v + 1);
      setMessage({ text: centre ? 'En plein milieu ! +3' : 'Entre les perches ! +2', good: true });
    } else {
      setMisses((v) => v + 1);
      setStreak(0);
      setMessage({ text: short(s.power) ? 'Trop court…' : off < kick.half * 1.12 ? 'Poteau ! Aïe…' : s.power > kick.hi ? 'Dévissé !' : 'À côté…', good: false });
    }
    s.hold = 0.85;
    setPhase('result');
  }

  function next() {
    const s = g.current;
    if (misses >= LIVES) {
      s.over = true;
      onOver(score);
      return;
    }
    setMessage(null);
    setKick(makeKick(n + 1));
    setN(n + 1);
    s.t = Math.random() * 4;
    s.power = 0;
    powerV.setValue(0);
    ballX.setValue(0);
    ballY.setValue(0);
    ballS.setValue(1);
    spin.setValue(0);
    setPhase('aim');
  }

  useGameLoop(true, (dt) => {
    const s = g.current;
    if (s.over) return;
    s.t += dt;
    if (phase === 'aim') {
      s.aim = Math.sin(s.t * (1.7 + hard * 1.9)) * 0.95;
      aimV.setValue(s.aim);
    } else if (phase === 'power') {
      const k = (s.t * (0.62 + hard * 0.6)) % 2;
      s.power = k < 1 ? k : 2 - k;
      powerV.setValue(s.power);
    } else if (phase === 'fly') {
      s.fly = Math.min(1, s.fly + dt / FLIGHT);
      const f = s.fly;
      const x = s.aim * f + (s.end - s.aim) * f * f;
      const top = short(s.power) ? barY + H * 0.05 : barY - postH * 0.45;
      ballX.setValue(x * reach);
      ballY.setValue((top - ground) * f - Math.sin(f * Math.PI) * H * (short(s.power) ? 0.1 : 0.17));
      ballS.setValue(1 - 0.72 * f);
      spin.setValue(f * 3);
      if (f === 1) land();
    } else if (phase === 'result') {
      s.hold -= dt;
      if (s.hold <= 0) next();
    }
  });

  function tap() {
    const s = g.current;
    if (phase === 'aim') {
      haptic();
      s.t = 0;
      setPhase('power');
    } else if (phase === 'power') {
      haptic();
      // Trop fort : le ballon part de travers, du côté du vent.
      const pull = s.power > kick.hi ? (s.power - kick.hi) * 1.5 * (kick.wind < 0 ? -1 : 1) : 0;
      s.end = s.aim + kick.wind * 0.3 + pull;
      s.fly = 0;
      setPhase('fly');
    }
  }
  useKeys(true, (key, down) => {
    if (key !== ' ' && key !== 'Enter') return false;
    if (down) tap();
    return true;
  });

  const postX = W / 2 + kick.posts * reach;
  const gap = kick.half * reach;
  const pole = Math.max(3, 5 * size);
  const wind = Math.abs(Math.round(kick.wind * 40));
  const gauge = H * 0.42;

  return (
    <Pressable
      {...instantPress}
      onPressIn={tap}
      accessibilityRole="button"
      accessibilityLabel={phase === 'aim' ? 'Valider la direction' : 'Valider la puissance'}
      style={{ width: W, height: H, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.borderStrong, ...noSelect }}
    >
      {/* Ciel du soir, tribunes, pelouse */}
      <LinearGradient colors={['#1b1430', '#5a2b3a', '#d9793a']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: H * 0.48 }} />
      {[0.08, 0.92].map((x) => (
        <View key={x} style={{ position: 'absolute', left: W * x - 12, top: H * 0.1, width: 24, height: 12, borderRadius: 4, backgroundColor: '#ffe9b8', shadowColor: '#ffe9b8', shadowOpacity: 0.9, shadowRadius: 18, shadowOffset: { width: 0, height: 0 } }} />
      ))}
      <View style={{ position: 'absolute', left: 0, right: 0, top: H * 0.38, height: H * 0.1, backgroundColor: '#2a1a22' }} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: H * 0.4, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', height: H * 0.075, overflow: 'hidden' }}>
        {Array.from({ length: 60 }, (_, i) => (
          <View key={i} style={{ width: 5, height: 5, borderRadius: 3, margin: 2, backgroundColor: ['#e8a0a0', '#f5a524', '#fbf1e3', '#7dd3fc', '#8a7562'][(i * 7) % 5], opacity: 0.55 }} />
        ))}
      </View>
      <LinearGradient colors={['#2a8a52', '#1a5f39']} style={{ position: 'absolute', left: 0, right: 0, top: H * 0.48, bottom: 0 }} />
      {[0.53, 0.63, 0.78].map((y, i) => (
        <View key={y} style={{ position: 'absolute', left: 0, right: 0, top: H * y, height: H * (0.04 + i * 0.03), backgroundColor: 'rgba(255,255,255,0.05)' }} />
      ))}
      <View style={{ position: 'absolute', left: 0, right: 0, top: H * 0.5, height: 2, backgroundColor: 'rgba(255,255,255,0.7)' }} />

      {/* Perches */}
      {[-1, 1].map((side) => (
        <View key={side} style={{ position: 'absolute', left: postX + side * gap - pole / 2, top: barY - postH, width: pole, height: postH + H * 0.075, backgroundColor: '#fff7ea', borderRadius: 2 }} />
      ))}
      <View style={{ position: 'absolute', left: postX - gap, top: barY, width: gap * 2, height: pole, backgroundColor: '#fff7ea' }} />

      {/* Ligne de visée */}
      {phase === 'aim' || phase === 'power'
        ? [0.2, 0.38, 0.56, 0.74, 0.92].map((f) => (
            <Animated.View
              key={f}
              style={{
                position: 'absolute',
                left: W / 2 - 4,
                top: ground + (barY - ground) * f - 4,
                width: 9 - f * 4,
                height: 9 - f * 4,
                borderRadius: 5,
                backgroundColor: phase === 'aim' ? colors.amberSoft : '#fff',
                transform: [{ translateX: aimV.interpolate({ inputRange: [-1, 1], outputRange: [-reach * f, reach * f] }) }],
              }}
            />
          ))
        : null}

      {/* Ballon */}
      <Animated.Text
        style={{
          position: 'absolute',
          left: W / 2 - 24,
          top: ground - 30,
          width: 48,
          textAlign: 'center',
          fontSize: 38,
          transform: [{ translateX: ballX }, { translateY: ballY }, { scale: ballS }, { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
        }}
      >
        🏉
      </Animated.Text>

      {/* Jauge de puissance */}
      <View style={{ position: 'absolute', right: 16, bottom: H * 0.08, width: 22, height: gauge, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.45)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)', overflow: 'hidden', opacity: phase === 'aim' ? 0.45 : 1 }}>
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: `${kick.lo * 100}%`, height: `${(kick.hi - kick.lo) * 100}%`, backgroundColor: '#4ade80' }} />
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: `${kick.hi * 100}%`, top: 0, backgroundColor: alpha('#ef4444', 0.7) }} />
        <Animated.View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 5, backgroundColor: '#fff', transform: [{ translateY: powerV.interpolate({ inputRange: [0, 1], outputRange: [0, -(gauge - 7)] }) }] }} />
      </View>

      {/* Tableau de bord */}
      <View style={{ position: 'absolute', left: 12, right: 12, top: 12, flexDirection: 'row', justifyContent: 'space-between' }}>
        <View style={{ backgroundColor: 'rgba(10,6,4,0.6)', borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 6 }}>
          <Text style={{ color: '#fff', fontSize: 26, fontWeight: '900', fontFamily: fonts.family, fontVariant: ['tabular-nums'] }}>{score}</Text>
          <Text style={{ color: colors.muted, fontSize: 11 }}>{streak > 1 ? `🔥 ${streak} de suite` : `${kick.distance} mètres`}</Text>
        </View>
        <View style={{ backgroundColor: 'rgba(10,6,4,0.6)', borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 6, alignItems: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>{wind ? `Vent ${wind} km/h` : 'Pas de vent'}</Text>
          <Text style={{ color: wind ? '#7dd3fc' : colors.faint, fontSize: 17, fontWeight: '900', letterSpacing: -2 }}>{!wind ? '·' : (kick.wind > 0 ? '→' : '←').repeat(wind > 25 ? 3 : wind > 12 ? 2 : 1)}</Text>
        </View>
        <View style={{ backgroundColor: 'rgba(10,6,4,0.6)', borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 6, justifyContent: 'center' }}>
          <Text accessibilityLabel={`${LIVES - misses} essais restants`} style={{ fontSize: 17 }}>
            {'🏉'.repeat(LIVES - misses)}
            <Text style={{ opacity: 0.25 }}>{'🏉'.repeat(misses)}</Text>
          </Text>
        </View>
      </View>

      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: H * 0.55, alignItems: 'center' }}>
        {message ? (
          <Text accessibilityLiveRegion="polite" style={{ color: message.good ? '#4ade80' : '#ffb4a8', fontSize: 25, fontWeight: '900', textShadowColor: '#000', textShadowRadius: 8, fontFamily: fonts.family }}>{message.text}</Text>
        ) : phase === 'aim' || phase === 'power' ? (
          <Text style={{ color: '#fff', fontSize: 15, fontWeight: '800', textShadowColor: '#000', textShadowRadius: 6 }}>{phase === 'aim' ? 'Touche pour choisir la direction' : 'Touche dans la zone verte'}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}
