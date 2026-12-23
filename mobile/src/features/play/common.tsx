// Briques de l'onglet Jouer : classement, chiffres clés, compteur animé.
import { router } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Card, Empty, haptic, UserAvatar } from '../../components/ui';
import { alpha, colors, fonts, fs, glass, radius, spacing, useDisplaySettings } from '../../lib/theme';
import type { DuelOutcome } from '../../lib/types-play';

export const ordinal = (n: number) => (n === 1 ? '1er' : `${n}e`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${Math.abs(n) > 1 ? many : one}`;

export const OUTCOME: Record<DuelOutcome, { label: string; color: string; emoji: string }> = {
  victoire: { label: 'Victoire', color: '#4ade80', emoji: '🏆' },
  nul: { label: 'Match nul', color: '#fbbf24', emoji: '🤝' },
  défaite: { label: 'Défaite', color: '#ef4444', emoji: '😤' },
};

export interface RankLine {
  rank: number;
  userId: number;
  username: string;
  me: boolean;
}

/** Classement : podium en couleurs, ma ligne surlignée, et rappelée en bas si je suis plus loin. */
export function Ranking<T extends RankLine>({
  rows,
  me,
  total,
  value,
  detail,
  unit,
  empty,
}: {
  rows: T[];
  me?: T | null;
  total?: number;
  value: (r: T) => string | number;
  detail?: (r: T) => string;
  unit?: string;
  empty: string;
}) {
  if (!rows.length) {
    return (
      <Card>
        <Empty emoji="🏆" title="Personne au classement" text={empty} />
      </Card>
    );
  }
  const list = me && !rows.some((r) => r.userId === me.userId) ? [...rows, me] : rows;
  return (
    <Card style={{ paddingVertical: spacing.sm, paddingHorizontal: spacing.sm }}>
      {list.map((r, i) => (
        <View key={r.userId}>
          {i === rows.length ? <Text style={{ color: colors.faint, textAlign: 'center', lineHeight: 16 }}>⋯</Text> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${ordinal(r.rank)}, ${r.username}, ${value(r)} ${unit ?? ''}`}
            onPress={() => router.push(`/profil/${r.userId}`)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
              paddingVertical: 8,
              paddingHorizontal: spacing.sm,
              borderRadius: radius.sm,
              backgroundColor: r.me ? alpha(colors.accent, 0.14) : 'transparent',
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text style={{ width: 30, textAlign: 'center', fontSize: r.rank <= 3 ? 20 : fs(14), color: colors.muted, fontWeight: '800' }}>{['🥇', '🥈', '🥉'][r.rank - 1] ?? r.rank}</Text>
            <UserAvatar name={r.username} size={34} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontWeight: r.me ? '900' : '700', fontSize: fs(15) }}>
                {r.username}
                {r.me ? ' (toi)' : ''}
              </Text>
              {detail ? (
                <Text numberOfLines={1} style={{ color: colors.muted, fontSize: fs(12) }}>
                  {detail(r)}
                </Text>
              ) : null}
            </View>
            <Text style={{ color: colors.amberSoft, fontWeight: '900', fontSize: fs(18), fontVariant: ['tabular-nums'] }}>
              {value(r)}
              {unit ? <Text style={{ color: colors.faint, fontSize: fs(12), fontWeight: '600' }}> {unit}</Text> : null}
            </Text>
          </Pressable>
        </View>
      ))}
      {total && total > list.length ? <Text style={{ color: colors.faint, fontSize: fs(12), textAlign: 'center', marginTop: spacing.xs }}>{total} joueurs classés</Text> : null}
    </Card>
  );
}

/** Rangée de chiffres clés. */
export function Tiles({ items }: { items: { label: string; value: string | number; color?: string }[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md }}>
      {items.map((t) => (
        <View key={t.label} style={[glass(), { flex: 1, alignItems: 'center', borderRadius: radius.md, paddingVertical: spacing.md, paddingHorizontal: 4 }]}>
          <Text style={{ color: t.color ?? colors.text, fontSize: fs(22), fontWeight: '900', letterSpacing: -0.5, fontVariant: ['tabular-nums'], fontFamily: fonts.family }}>{t.value}</Text>
          <Text numberOfLines={1} style={{ color: colors.muted, fontSize: fs(11.5), marginTop: 2 }}>
            {t.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Nombre qui grimpe jusqu'à sa valeur. */
export function useCountUp(target: number, ms = 900) {
  const { reduceMotion } = useDisplaySettings();
  const [v, setV] = useState(0);
  useEffect(() => {
    if (reduceMotion || !target) return;
    const t0 = Date.now();
    const t = setInterval(() => {
      const k = Math.min(1, (Date.now() - t0) / ms);
      setV(Math.round(target * (1 - (1 - k) ** 3)));
      if (k === 1) clearInterval(t);
    }, 32);
    return () => clearInterval(t);
  }, [target, ms, reduceMotion]);
  return reduceMotion || !target ? target : v;
}

/** Carte de l'onglet Jouer : grosse icône, titre, une phrase, et une info à droite. */
export function PlayCard({
  icon,
  title,
  text,
  badge,
  onPress,
  children,
}: {
  icon: string;
  title: string;
  text: string;
  badge?: ReactNode;
  onPress: () => void;
  children?: ReactNode;
}) {
  return (
    <Card onPress={onPress} accessibilityLabel={`${title} : ${text}`} style={{ padding: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ width: 54, height: 54, borderRadius: 18, backgroundColor: alpha(colors.accent, 0.16), alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: alpha(colors.accent, 0.35) }}>
          <Text style={{ fontSize: 28 }}>{icon}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ color: colors.text, fontSize: fs(17), fontWeight: '800', letterSpacing: -0.3, fontFamily: fonts.family }}>{title}</Text>
          <Text style={{ color: colors.muted, fontSize: fs(13), marginTop: 2, lineHeight: 18 }}>{text}</Text>
        </View>
        {badge}
        <Text style={{ color: colors.faint, fontSize: 22, marginLeft: 2 }}>›</Text>
      </View>
      {children}
    </Card>
  );
}

/** Pastille cliquable. */
export function Chip({ label, on, onPress, accessibilityLabel, fill }: { label: string; on?: boolean; onPress: () => void; accessibilityLabel?: string; /** Partage la largeur avec ses voisines. */ fill?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!on }}
      onPress={() => {
        haptic();
        onPress();
      }}
      style={({ pressed }) => ({
        borderRadius: 999,
        borderWidth: 1,
        borderColor: on ? colors.accent : colors.border,
        backgroundColor: on ? alpha(colors.accent, 0.2) : 'rgba(255,240,220,0.05)',
        paddingHorizontal: fill ? 2 : 11,
        paddingVertical: 6,
        alignItems: 'center',
        ...(fill ? { flex: 1, maxWidth: 120 } : null),
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Text numberOfLines={1} style={{ color: on ? colors.amberSoft : colors.text, fontSize: fs(12.5), fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}
