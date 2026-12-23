// 🔪 La découpe du saucisson : il avance sous le couteau, à toi de couper la bonne épaisseur.
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { FadeIn, haptic } from '../../components/ui';
import { alpha, colors, fonts, radius } from '../../lib/theme';
import { type GameProps, instantPress, noSelect, useGameLoop, useKeys } from './engine';

const SLICES = 10;
/** Trois séries : normale, fine, épaisse. La première tranche de chacune a un repère. */
const SERIES = [
  { from: 0, label: 'Épaisseur normale', size: 1 },
  { from: 4, label: 'Plus fines !', size: 0.62 },
  { from: 7, label: 'De belles tranches !', size: 1.45 },
];
const seriesOf = (i: number) => [...SERIES].reverse().find((s) => i >= s.from)!;

/** Points d'une tranche selon l'écart à l'épaisseur demandée. */
export const slicePoints = (width: number, target: number) => {
  const e = Math.abs(width - target) / target;
  return e <= 0.035 ? 100 : Math.max(0, Math.round(100 - (e - 0.035) * 210));
};

const colorOf = (p: number) => (p >= 90 ? '#4ade80' : p >= 60 ? '#f5a524' : p > 0 ? '#fb923c' : '#ef4444');

export function Saucisson({ width: W, height: H, onOver }: GameProps) {
  const [done, setDone] = useState<{ width: number; points: number }[]>([]);
  const [message, setMessage] = useState<{ text: string; color: string } | null>(null);
  const [out] = useState(() => new Animated.Value(0));
  const [knife] = useState(() => new Animated.Value(0));
  const [travel] = useState(() => new Animated.Value(0));
  const g = useRef({ width: 0, total: 0, pause: 0.9, chop: 0, over: false });

  const n = done.length;
  const serie = seriesOf(n);
  const unit = Math.min(W * 0.17, 74);
  const target = unit * serie.size;
  const speed = unit * (0.85 + n * 0.09);
  const knifeX = W * 0.46;
  const bodyH = Math.min(H * 0.27, 172);
  const top = H * 0.46 - bodyH / 2;
  const blade = bodyH * 0.78;
  const plate = Math.min(W - 24, 346);
  const total = done.reduce((a, s) => a + s.points, 0);

  function cut() {
    const s = g.current;
    if (s.pause > 0 || s.over || n >= SLICES || s.width < 4) return;
    haptic();
    const points = slicePoints(s.width, target);
    const e = (s.width - target) / target;
    setDone((d) => [...d, { width: s.width, points }]);
    setMessage({ text: points === 100 ? 'Parfaite ! 100' : `${points === 0 ? 'Ratée' : e > 0 ? 'Trop épaisse' : 'Trop fine'} · ${points}`, color: colorOf(points) });
    s.width = 0;
    s.chop = 0.2;
    // Un temps de pose plus long quand l'épaisseur change.
    s.pause = SERIES.some((x) => x.from === n + 1) ? 1.25 : n + 1 >= SLICES ? 1 : 0.5;
    out.setValue(0);
  }

  useGameLoop(true, (dt) => {
    const s = g.current;
    if (s.over) return;
    if (s.chop > 0) {
      s.chop = Math.max(0, s.chop - dt);
      knife.setValue(Math.sin((1 - s.chop / 0.2) * Math.PI));
    }
    if (s.pause > 0) {
      s.pause -= dt;
      if (s.pause <= 0 && n >= SLICES) {
        s.over = true;
        onOver(total);
      }
      return;
    }
    if (n >= SLICES) return;
    s.width += speed * dt;
    s.total += speed * dt;
    out.setValue(s.width);
    travel.setValue(s.total % 60);
    if (s.width > target * 2.1) cut();
  });

  useKeys(true, (key, down) => {
    if (key !== ' ' && key !== 'Enter') return false;
    if (down) cut();
    return true;
  });

  const guide = n < SLICES && n === serie.from;
  return (
    <Pressable {...instantPress} onPressIn={cut} accessibilityRole="button" accessibilityLabel="Couper" style={{ width: W, height: H, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: colors.borderStrong, ...noSelect }}>
      {/* Le comptoir en bois, éclairé d'en haut */}
      <LinearGradient colors={['#5b3a24', '#3a2417', '#1f120b']} locations={[0, 0.45, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      {[0.14, 0.31, 0.5, 0.7, 0.87].map((x, i) => (
        <View key={x} style={{ position: 'absolute', left: W * x, top: 0, bottom: 0, width: 2, backgroundColor: i % 2 ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.14)' }} />
      ))}
      {/* Planche */}
      <LinearGradient colors={['#c58f58', '#9a6536']} style={{ position: 'absolute', left: W * 0.03, right: W * 0.03, top: top - 34, height: bodyH + 78, borderRadius: 22, borderWidth: 2, borderColor: '#7d4f28' }} />
      {[0.2, 0.45, 0.7].map((y) => (
        <View key={y} style={{ position: 'absolute', left: W * 0.06, right: W * 0.06, top: top - 34 + (bodyH + 78) * y, height: 1.5, backgroundColor: 'rgba(90,50,20,0.35)' }} />
      ))}

      {/* Corps du saucisson, à gauche du couteau */}
      <View style={{ position: 'absolute', left: 0, width: knifeX, top, height: bodyH, overflow: 'hidden', borderTopRightRadius: 6, borderBottomRightRadius: 6 }}>
        <Skin height={bodyH} width={knifeX + 80} travel={travel} />
      </View>
      {/* Tranche en cours, à droite du couteau */}
      <View style={{ position: 'absolute', left: knifeX, right: 0, top, height: bodyH, overflow: 'hidden' }}>
        <Animated.View style={{ position: 'absolute', left: -W, width: W, height: bodyH, borderTopRightRadius: 10, borderBottomRightRadius: 10, overflow: 'hidden', transform: [{ translateX: out }] }}>
          <LinearGradient colors={['#e9c9ad', '#b4232c', '#7d141b']} locations={[0, 0.35, 1]} style={{ flex: 1 }} />
          <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 10, backgroundColor: '#e8a0a0', borderTopRightRadius: 10, borderBottomRightRadius: 10 }} />
        </Animated.View>
      </View>
      {guide ? <View style={{ position: 'absolute', left: knifeX + target - 1, top: top - 14, height: bodyH + 28, width: 0, borderLeftWidth: 3, borderStyle: 'dashed', borderColor: '#fff7ea' }} /> : null}

      {/* Couteau */}
      <Animated.View style={{ position: 'absolute', left: knifeX - 5, top: top - 64 - blade + 14, transform: [{ translateY: knife.interpolate({ inputRange: [0, 1], outputRange: [0, bodyH - 6] }) }] }}>
        <View style={{ width: 24, height: 64, marginLeft: -7, borderRadius: 9, backgroundColor: '#2a1607', borderWidth: 2, borderColor: '#6b4424', justifyContent: 'space-evenly', alignItems: 'center' }}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: '#c9a06a' }} />
          ))}
        </View>
        <LinearGradient colors={['#ffffff', '#b9c0c9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ width: 10, height: blade, borderBottomLeftRadius: 9 }} />
      </Animated.View>

      {/* Tableau de bord */}
      <View style={{ position: 'absolute', left: 12, right: 12, top: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <View style={{ backgroundColor: 'rgba(10,6,4,0.6)', borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 6 }}>
          <Text style={{ color: '#fff', fontSize: 26, fontWeight: '900', fontFamily: fonts.family, fontVariant: ['tabular-nums'] }}>{total}</Text>
          <Text style={{ color: colors.muted, fontSize: 11 }}>
            tranche {Math.min(n + 1, SLICES)}/{SLICES}
          </Text>
        </View>
        <View style={{ backgroundColor: 'rgba(10,6,4,0.6)', borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 8, alignItems: 'center' }}>
          <Text style={{ color: colors.amberSoft, fontSize: 13, fontWeight: '800' }}>{serie.label}</Text>
          {/* Modèle à taille réelle */}
          <View style={{ width: target, height: 14, borderRadius: 4, marginTop: 5, backgroundColor: '#b4232c', borderWidth: 1, borderColor: '#e8a0a0' }} />
        </View>
      </View>

      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: top + bodyH + 54, alignItems: 'center' }}>
        <Text accessibilityLiveRegion="polite" style={{ color: message?.color ?? '#fff', fontSize: message ? 24 : 15, fontWeight: '900', fontFamily: fonts.family }}>
          {message?.text ?? 'Touche quand la tranche a la bonne épaisseur'}
        </Text>
      </View>

      {/* L'assiette */}
      <View style={{ position: 'absolute', left: (W - plate) / 2, width: plate, bottom: 12, height: 124, borderRadius: 62, backgroundColor: '#efe4d2', borderWidth: 3, borderColor: '#cdb996', shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } }}>
        <View style={{ position: 'absolute', left: 9, right: 9, top: 9, bottom: 9, borderRadius: 50, borderWidth: 1.5, borderColor: 'rgba(150,120,80,0.35)' }} />
      </View>
      <View style={{ position: 'absolute', left: (W - 262) / 2, width: 262, bottom: 24, height: 100, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignContent: 'center', gap: 5 }}>
        {done.map((s, i) => (
          <FadeIn key={i}>
            <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: '#a82029', borderWidth: 3, borderColor: colorOf(s.points), alignItems: 'center', justifyContent: 'center' }}>
              {[[9, 10], [28, 8], [18, 27], [30, 25], [7, 26]].map(([x, y]) => (
                <View key={`${x}-${y}`} style={{ position: 'absolute', left: x, top: y, width: 5, height: 5, borderRadius: 3, backgroundColor: alpha('#ffe9dc', 0.8) }} />
              ))}
              <Text style={{ color: '#fff', fontWeight: '900', fontSize: 14, textShadowColor: '#000', textShadowRadius: 4 }}>{s.points}</Text>
            </View>
          </FadeIn>
        ))}
      </View>
    </Pressable>
  );
}

/** La peau du saucisson : dégradé, farine et ficelle qui défilent. */
function Skin({ height, width, travel }: { height: number; width: number; travel: Animated.Value }) {
  return (
    <View style={{ width, height }}>
      <LinearGradient colors={['#e2b896', '#a8553f', '#6d2a22']} locations={[0, 0.45, 1]} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <Animated.View style={{ position: 'absolute', left: -60, top: 0, bottom: 0, width: width + 60, transform: [{ translateX: travel }] }}>
        {Array.from({ length: Math.ceil((width + 60) / 60) }, (_, i) => (
          <View key={i} style={{ position: 'absolute', left: i * 60, top: 0, bottom: 0, width: 60 }}>
            <View style={{ position: 'absolute', left: 28, top: -4, bottom: -4, width: 3, backgroundColor: 'rgba(255,247,234,0.5)', transform: [{ rotate: '14deg' }] }} />
            {[[8, 0.16], [44, 0.3], [16, 0.55], [50, 0.68], [30, 0.84]].map(([x, y]) => (
              <View key={x} style={{ position: 'absolute', left: x, top: height * y, width: 9, height: 4, borderRadius: 3, backgroundColor: 'rgba(255,240,220,0.45)' }} />
            ))}
          </View>
        ))}
      </Animated.View>
    </View>
  );
}
