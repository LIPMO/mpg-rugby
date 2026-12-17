// Visage dessiné pour un joueur sans photo : un mélange de teint, coupe, barbe, casque et maillot,
// toujours le même pour un même joueur (calculé à partir de son nom et de son club).
import { View } from 'react-native';

const SKINS = ['#f5d0b0', '#eab38a', '#d99a6c', '#b97a4d', '#8d5a36', '#6b4226'];
const HAIRS = ['#1c1917', '#3f2a1d', '#6b4423', '#c9a15a', '#a0442a', '#8b8b8b'];
const BACKS = ['#334155', '#1e3a5f', '#3b2f4a', '#2f4a3b', '#4a3b2f', '#3a3f4b'];

function hash(s: string) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** Assombrit une couleur #rrggbb (f entre 0 et 1). */
function shade(hex: string, f: number) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => c(v).toString(16).padStart(2, '0')).join('')}`;
}

export function faceTraits(seed: string) {
  const h = hash(seed);
  const pick = <T,>(arr: T[], shift: number) => arr[(h >>> shift) % arr.length];
  return {
    skin: pick(SKINS, 0),
    hair: pick(HAIRS, 4),
    back: pick(BACKS, 8),
    style: (h >>> 12) % 6, // 0 crâne rasé, 1 court, 2 volume, 3 casque de mêlée, 4 bandeau, 5 man bun
    beard: (h >>> 16) % 3 === 0,
    stripe: (h >>> 20) % 2 === 0,
  };
}

export function GeneratedFace({ d, seed, jersey }: { d: number; seed: string; jersey: string }) {
  const t = faceTraits(seed);
  const abs = { position: 'absolute' as const };
  const headW = d * 0.44, headH = d * 0.5, headTop = d * 0.2, headLeft = (d - headW) / 2;
  const cap = shade(jersey, 0.75);
  return (
    <View style={{ width: d, height: d, borderRadius: d / 2, overflow: 'hidden', backgroundColor: t.back }} pointerEvents="none">
      {/* maillot */}
      <View style={{ ...abs, left: d * 0.08, top: d * 0.72, width: d * 0.84, height: d * 0.5, borderRadius: d * 0.28, backgroundColor: jersey, overflow: 'hidden' }}>
        {t.stripe ? <View style={{ ...abs, left: 0, right: 0, top: d * 0.1, height: d * 0.07, backgroundColor: 'rgba(255,255,255,0.85)' }} /> : null}
      </View>
      {/* cou */}
      <View style={{ ...abs, left: (d - d * 0.2) / 2, top: d * 0.6, width: d * 0.2, height: d * 0.16, backgroundColor: shade(t.skin, 0.88) }} />
      {/* col */}
      <View style={{ ...abs, left: (d - d * 0.26) / 2, top: d * 0.7, width: d * 0.26, height: d * 0.06, borderRadius: d * 0.03, backgroundColor: shade(jersey, 0.6) }} />
      {/* oreilles */}
      {t.style !== 3 ? (
        <>
          <View style={{ ...abs, left: headLeft - d * 0.04, top: d * 0.4, width: d * 0.1, height: d * 0.12, borderRadius: d * 0.05, backgroundColor: shade(t.skin, 0.92) }} />
          <View style={{ ...abs, left: headLeft + headW - d * 0.06, top: d * 0.4, width: d * 0.1, height: d * 0.12, borderRadius: d * 0.05, backgroundColor: shade(t.skin, 0.92) }} />
        </>
      ) : null}
      {/* tête */}
      <View style={{ ...abs, left: headLeft, top: headTop, width: headW, height: headH, borderRadius: headW / 2, backgroundColor: t.skin }} />
      {/* barbe */}
      {t.beard ? (
        <View style={{ ...abs, left: headLeft + d * 0.01, top: headTop + headH * 0.58, width: headW - d * 0.02, height: headH * 0.42, borderBottomLeftRadius: headW / 2, borderBottomRightRadius: headW / 2, backgroundColor: t.hair, opacity: 0.9 }} />
      ) : null}
      {/* yeux */}
      <View style={{ ...abs, left: d * 0.4, top: d * 0.42, width: d * 0.05, height: d * 0.05, borderRadius: d * 0.025, backgroundColor: '#1f2937' }} />
      <View style={{ ...abs, left: d * 0.55, top: d * 0.42, width: d * 0.05, height: d * 0.05, borderRadius: d * 0.025, backgroundColor: '#1f2937' }} />
      {/* cheveux / casque */}
      {t.style === 1 || t.style === 4 ? (
        <View style={{ ...abs, left: headLeft - d * 0.01, top: headTop - d * 0.02, width: headW + d * 0.02, height: headH * 0.3, borderTopLeftRadius: headW / 2, borderTopRightRadius: headW / 2, backgroundColor: t.hair }} />
      ) : null}
      {t.style === 2 ? (
        <View style={{ ...abs, left: headLeft - d * 0.04, top: headTop - d * 0.07, width: headW + d * 0.08, height: headH * 0.46, borderTopLeftRadius: headW, borderTopRightRadius: headW, borderBottomLeftRadius: d * 0.06, borderBottomRightRadius: d * 0.06, backgroundColor: t.hair }} />
      ) : null}
      {t.style === 5 ? (
        <>
          <View style={{ ...abs, left: (d - d * 0.16) / 2, top: headTop - d * 0.11, width: d * 0.16, height: d * 0.14, borderRadius: d * 0.08, backgroundColor: t.hair }} />
          <View style={{ ...abs, left: headLeft - d * 0.01, top: headTop - d * 0.01, width: headW + d * 0.02, height: headH * 0.26, borderTopLeftRadius: headW / 2, borderTopRightRadius: headW / 2, backgroundColor: t.hair }} />
        </>
      ) : null}
      {t.style === 3 ? (
        <>
          <View style={{ ...abs, left: headLeft - d * 0.05, top: headTop - d * 0.05, width: headW + d * 0.1, height: headH * 0.62, borderTopLeftRadius: headW, borderTopRightRadius: headW, borderBottomLeftRadius: d * 0.05, borderBottomRightRadius: d * 0.05, backgroundColor: cap }} />
          <View style={{ ...abs, left: headLeft + d * 0.02, top: headTop + headH * 0.3, width: headW - d * 0.04, height: headH * 0.36, borderRadius: d * 0.06, backgroundColor: t.skin }} />
          <View style={{ ...abs, left: d * 0.4, top: d * 0.42, width: d * 0.05, height: d * 0.05, borderRadius: d * 0.025, backgroundColor: '#1f2937' }} />
          <View style={{ ...abs, left: d * 0.55, top: d * 0.42, width: d * 0.05, height: d * 0.05, borderRadius: d * 0.025, backgroundColor: '#1f2937' }} />
        </>
      ) : null}
      {t.style === 4 ? (
        <View style={{ ...abs, left: headLeft - d * 0.01, top: headTop + headH * 0.18, width: headW + d * 0.02, height: d * 0.05, backgroundColor: '#f8fafc' }} />
      ) : null}
    </View>
  );
}
