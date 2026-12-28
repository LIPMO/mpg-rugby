// Briques du Top 14 : blason de club, match, forme, choix de la journée.
import { LinearGradient } from 'expo-linear-gradient';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, type ScrollViewInstance, Text, View } from 'react-native';
import { haptic } from '../../components/ui';
import { clubColors, clubShort } from '../../lib/clubs';
import { alpha, colors, fonts, fs, glass, radius, shade, spacing } from '../../lib/theme';
import type { ClubSide, RealMatch, Result, RoundRef } from '../../lib/types-play';

/** Luminosité perçue (0 noir, 1 blanc) d'une couleur #rrggbb. */
function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** Blason dessiné : couleurs et code du club (aucun logo officiel). */
export function ClubCrest({ club, size = 36 }: { club: string; size?: number }) {
  const [c1, c2] = clubColors(club);
  const dark = luminance(c1) < 0.6;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size * 1.08,
        borderTopLeftRadius: size * 0.24,
        borderTopRightRadius: size * 0.24,
        borderBottomLeftRadius: size * 0.5,
        borderBottomRightRadius: size * 0.5,
        overflow: 'hidden',
        borderWidth: Math.max(1, size * 0.04),
        borderColor: 'rgba(255,247,234,0.55)',
      }}
    >
      <LinearGradient colors={[shade(c1, 0.18), c1, c2, c2]} locations={[0, 0.7, 0.7, 1]} style={{ flex: 1, alignItems: 'center', paddingTop: size * 0.24 }}>
        <Text numberOfLines={1} style={{ color: dark ? '#fff' : '#15100c', fontSize: size * 0.3, lineHeight: size * 0.36, fontWeight: '900', letterSpacing: -0.3, fontFamily: fonts.family }}>
          {clubShort(club)}
        </Text>
      </LinearGradient>
    </View>
  );
}

const RESULT = {
  V: { label: 'victoire', color: '#4ade80', on: '#052e16' },
  N: { label: 'nul', color: '#fbbf24', on: '#2a1607' },
  D: { label: 'défaite', color: '#ef4444', on: '#fff' },
} as const;

/** Les derniers résultats, du plus ancien au plus récent. */
export function FormDots({ form, size = 18 }: { form: Result[]; size?: number }) {
  if (!form.length) return null;
  return (
    <View accessible accessibilityLabel={`Forme : ${form.map((f) => RESULT[f].label).join(', ')}`} style={{ flexDirection: 'row', gap: 3 }}>
      {form.map((f, i) => (
        <View key={i} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: RESULT[f].color, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: RESULT[f].on, fontSize: size * 0.56, fontWeight: '900' }}>{f}</Text>
        </View>
      ))}
    </View>
  );
}

export const hour = (iso: string) => new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
export const longDay = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

/** « 20:05 », ou ce qu'on sait quand la Ligue n'a pas encore fixé l'horaire. */
export const kickLabel = (m: Pick<RealMatch, 'kickoff' | 'provisional'>) => (m.kickoff && !m.provisional ? hour(m.kickoff) : 'Horaire à venir');
const weekend = (iso: string) => `Week-end du ${new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;

export function statusOf(m: Pick<RealMatch, 'status' | 'kickoff' | 'provisional'>): { label: string; color: string } {
  if (m.status === 'finished') return { label: 'Terminé', color: colors.faint };
  if (m.status === 'postponed') return { label: 'Reporté', color: colors.warning };
  if (m.status === 'live') return { label: '● En cours', color: colors.danger };
  return { label: m.kickoff && !m.provisional ? hour(m.kickoff) : 'À venir', color: colors.amberSoft };
}

/** Une équipe sur sa ligne : blason, nom, et ce qu'on veut à droite (score, saisie…). */
export function TeamLine({ side, bold, dimmed, right, size = 32 }: { side: ClubSide; bold?: boolean; dimmed?: boolean; right?: ReactNode; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: size + 6 }}>
      <ClubCrest club={side.club} size={size} />
      <Text numberOfLines={1} style={{ flex: 1, color: dimmed ? colors.muted : colors.text, fontSize: fs(15.5), fontWeight: bold ? '800' : '600', fontFamily: fonts.family }}>
        {side.club}
      </Text>
      {right}
    </View>
  );
}

/** Un match du Top 14 : les deux équipes l'une sous l'autre, le score et l'état à droite. */
export function MatchRow({ match, onPress, highlight, first, footer }: { match: RealMatch; onPress?: () => void; highlight?: string; first?: boolean; footer?: ReactNode }) {
  const { home, away } = match;
  const known = home.score !== null && away.score !== null;
  const winner = known ? Math.sign(home.score! - away.score!) : 0;
  const st = statusOf(match);
  const score = (side: ClubSide, won: boolean, lost: boolean) =>
    known ? (
      <Text style={{ width: 38, textAlign: 'right', color: lost ? colors.muted : colors.text, fontSize: fs(19), fontWeight: won ? '900' : '700', fontVariant: ['tabular-nums'], fontFamily: fonts.family }}>
        {side.score}
      </Text>
    ) : null;
  return (
    <Pressable
      disabled={!onPress}
      onPress={() => {
        haptic();
        onPress?.();
      }}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={known ? `${home.club} ${home.score}, ${away.club} ${away.score}, ${st.label}` : `${home.club} contre ${away.club}, ${st.label}`}
      style={({ pressed }) => ({ paddingVertical: spacing.md, borderTopWidth: first ? 0 : 1, borderColor: colors.border, opacity: pressed ? 0.7 : 1 })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ flex: 1, gap: 4 }}>
          <TeamLine side={home} bold={winner > 0 || highlight === home.club} dimmed={winner < 0} right={score(home, winner > 0, winner < 0)} />
          <TeamLine side={away} bold={winner < 0 || highlight === away.club} dimmed={winner > 0} right={score(away, winner < 0, winner > 0)} />
        </View>
        <View style={{ width: 72, alignItems: 'flex-end' }}>
          <Text style={{ color: st.color, fontSize: fs(match.status === 'scheduled' ? 17 : 12.5), fontWeight: '800', fontVariant: ['tabular-nums'], fontFamily: fonts.family }}>{st.label}</Text>
          {onPress ? <Text style={{ color: colors.faint, fontSize: fs(12), marginTop: 2 }}>détails ›</Text> : null}
        </View>
      </View>
      {footer}
    </Pressable>
  );
}

/** Regroupe les matchs par jour, dans l'ordre. */
export function byDay<T extends { kickoff: string | null; provisional?: boolean }>(matches: T[]): { day: string; matches: T[] }[] {
  const out: { day: string; matches: T[] }[] = [];
  for (const m of [...matches].sort((a, b) => (a.kickoff ?? '9').localeCompare(b.kickoff ?? '9'))) {
    const day = !m.kickoff ? 'Date à confirmer' : m.provisional ? weekend(m.kickoff) : longDay(m.kickoff);
    const last = out.at(-1);
    if (last?.day === day) last.matches.push(m);
    else out.push({ day, matches: [m] });
  }
  return out;
}

const CHIP = 58;
const GAP = 6;

/** Bandeau des journées, calé sur celle qui est choisie. */
export function RoundPicker({ rounds, value, onChange }: { rounds: RoundRef[]; value: number; onChange: (n: number) => void }) {
  const scroll = useRef<ScrollViewInstance>(null);
  const [width, setWidth] = useState(0);
  const index = rounds.findIndex((r) => r.number === value);
  useEffect(() => {
    if (width && index >= 0) scroll.current?.scrollTo({ x: Math.max(0, index * (CHIP + GAP) + CHIP / 2 - width / 2), animated: false });
  }, [index, width]);
  return (
    <ScrollView
      ref={scroll}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexGrow: 0, marginBottom: spacing.md }}
      contentContainerStyle={{ gap: GAP, paddingVertical: 2 }}
    >
      {rounds.map((r) => {
        const on = r.number === value;
        const dot = r.state === 'live' ? colors.danger : r.state === 'played' ? colors.success : null;
        return (
          <Pressable
            key={r.number}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`Journée ${r.number}${r.state === 'played' ? ', jouée' : r.state === 'live' ? ', en cours' : ''}`}
            onPress={() => {
              if (!on) haptic();
              onChange(r.number);
            }}
            style={[glass(on), { width: CHIP, alignItems: 'center', paddingVertical: 8, borderRadius: radius.md }, on && { backgroundColor: colors.accent, borderColor: colors.accent }]}
          >
            <Text style={{ color: on ? colors.onAccent : colors.text, fontWeight: '800', fontSize: 15, fontFamily: fonts.family }}>J{r.number}</Text>
            <View style={{ width: 6, height: 6, borderRadius: 3, marginTop: 4, backgroundColor: dot ?? (on ? alpha(colors.onAccent, 0.35) : colors.border) }} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Petite mention des sources (textes sous licence libre). */
export function Credits({ children }: { children: string }) {
  return <Text style={{ color: colors.faint, fontSize: fs(11), lineHeight: 16, marginTop: spacing.sm, marginBottom: spacing.lg }}>{children}</Text>;
}
