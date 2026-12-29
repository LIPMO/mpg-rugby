// Kit d'interface « Le Comptoir » : verre dépoli, lumière ambrée, pilules.
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  type TextStyle,
  Vibration,
  View,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { getServerUrl } from '../lib/api';
import { alpha, colors, fonts, glass, radius, shade, spacing, useDisplaySettings } from '../lib/theme';
import { typo } from '../lib/typo';

/** Routes affichées avec la barre d'onglets flottante. */
export const TAB_ROUTES = ['/', '/parties', '/bar', '/messages', '/potes'];
export const TAB_BAR_SPACE = 104;

export function useHasTabBar() {
  const path = usePathname();
  return TAB_ROUTES.includes(path);
}

/** Petit retour haptique (Android : vibration très courte, web : navigator.vibrate). */
export function haptic() {
  try {
    if (Platform.OS === 'android') Vibration.vibrate(8);
    else if (Platform.OS === 'web' && typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(6);
  } catch {
    // pas de vibreur : tant pis
  }
}

/** Fond chaud du bar : dégradé bois sombre + halos de lumière ambrée. */
export function Backdrop() {
  if (Platform.OS === 'web') return null; // le web dessine le fond en CSS (lib/webStyles)
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={['#2a1810', '#1a110c', colors.bg]} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      <View style={[styles.halo, { top: -160, left: -80, width: 380, height: 380, backgroundColor: 'rgba(245,165,36,0.10)' }]} />
      <View style={[styles.halo, { top: -60, right: -140, width: 300, height: 300, backgroundColor: 'rgba(180,35,44,0.10)' }]} />
      <View style={[styles.halo, { bottom: -180, left: 40, width: 360, height: 360, backgroundColor: 'rgba(31,111,74,0.08)' }]} />
    </View>
  );
}

/** Grand titre façon Apple, avec actions à droite. */
export function LargeTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <View style={styles.largeTitleRow}>
      <View style={{ flex: 1 }}>
        {subtitle ? <Text style={styles.kicker}>{subtitle}</Text> : null}
        <Text style={styles.largeTitle} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {right ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{right}</View> : null}
    </View>
  );
}

/** Écran défilant centré (largeur max pour le web / PC). */
export function Screen({
  children,
  refreshing,
  onRefresh,
  padded = true,
  edges,
  title,
  subtitle,
  right,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  padded?: boolean;
  edges?: ('top' | 'bottom')[];
  title?: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  const tabBar = useHasTabBar();
  const e = edges ?? (title ? ['top'] : tabBar ? [] : ['bottom']);
  return (
    <SafeAreaView style={styles.safe} edges={e}>
      <Backdrop />
      <ScrollView
        contentContainerStyle={[styles.scroll, padded && { padding: spacing.lg }, tabBar && { paddingBottom: TAB_BAR_SPACE }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.accent} colors={[colors.accent]} progressBackgroundColor={colors.bg2} /> : undefined}
      >
        <View style={styles.inner}>
          {title ? <LargeTitle title={title} subtitle={subtitle} right={right} /> : null}
          {children}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Apparition douce (fondu + légère montée). */
export function FadeIn({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: ViewStyle }) {
  const { reduceMotion } = useDisplaySettings();
  const [v] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  useEffect(() => {
    if (reduceMotion) return;
    Animated.timing(v, { toValue: 1, duration: 320, delay, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [v, delay, reduceMotion]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

export function Card({
  children,
  style,
  onPress,
  strong,
  accessibilityLabel,
}: {
  children: ReactNode;
  style?: ViewStyle;
  onPress?: () => void;
  strong?: boolean;
  accessibilityLabel?: string;
}) {
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={() => {
          haptic();
          onPress();
        }}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
          styles.card,
          glass(strong || hovered),
          pressed && { transform: [{ scale: 0.985 }], opacity: 0.92 },
          style,
        ]}
      >
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, glass(strong), style]}>{children}</View>;
}

export function H1({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[styles.h1, style]}>{children}</Text>;
}

export function H2({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[styles.h2, style]}>{children}</Text>;
}

/** Titre de section discret, en capitales. */
export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.section}>{children}</Text>
      {right}
    </View>
  );
}

export function P({ children, muted, style }: { children: ReactNode; muted?: boolean; style?: TextStyle }) {
  return <Text style={[styles.p, muted && { color: colors.muted }, style]}>{children}</Text>;
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  small,
  style,
  accessibilityLabel,
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'success' | 'ghost';
  disabled?: boolean;
  loading?: boolean;
  small?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
}) {
  const fg = variant === 'primary' ? colors.onAccent : variant === 'ghost' ? colors.accent : variant === 'success' ? '#052e16' : colors.text;
  const solid: Record<string, string> = { danger: colors.saucisson, success: colors.success, ghost: 'transparent' };
  const content = loading ? (
    <ActivityIndicator color={fg} />
  ) : (
    <Text style={[styles.buttonText, small && { fontSize: 14 }, { color: fg }]} numberOfLines={1}>
      {title}
    </Text>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: !!(disabled || loading) }}
      onPress={() => {
        haptic();
        onPress?.();
      }}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        variant === 'secondary' && glass(true),
        variant in solid && { backgroundColor: solid[variant] },
        variant === 'primary' && styles.primaryShadow,
        { opacity: disabled ? 0.45 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
        style,
      ]}
    >
      {variant === 'primary' ? (
        <LinearGradient
          colors={[shade(colors.accent, 0.45), colors.accent]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: radius.pill }]}
        />
      ) : null}
      {content}
    </Pressable>
  );
}

/** Bouton rond (icône/emoji) en verre. */
export function IconButton({ label, onPress, children, badge }: { label: string; onPress: () => void; children: ReactNode; badge?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={() => {
        haptic();
        onPress();
      }}
      style={({ pressed }) => [styles.iconButton, glass(true), pressed && { transform: [{ scale: 0.94 }] }]}
    >
      <Text style={{ fontSize: 18, color: colors.text }}>{children}</Text>
      {badge ? <CountBadge n={badge} style={{ position: 'absolute', top: -4, right: -4 }} /> : null}
    </Pressable>
  );
}

export function CountBadge({ n, style }: { n: number; style?: ViewStyle }) {
  if (!n) return null;
  return (
    <View style={[styles.countBadge, style]}>
      <Text style={styles.countBadgeText}>{n > 99 ? '99+' : n}</Text>
    </View>
  );
}

export function Input({ label, ...props }: TextInputProps & { label?: string }) {
  return (
    <View style={{ marginBottom: spacing.md }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={colors.faint} selectionColor={colors.accent} accessibilityLabel={label} {...props} style={[styles.input, props.style]} />
    </View>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <View style={styles.errorBox} accessibilityRole="alert">
      <Text style={styles.errorText}>{typeof children === 'string' ? typo(children) : children}</Text>
    </View>
  );
}

export function InfoBox({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'success' | 'warning' }) {
  const c = tone === 'success' ? colors.success : tone === 'warning' ? colors.warning : colors.accent;
  return (
    <View style={[styles.infoBox, { borderColor: alpha(c, 0.45), backgroundColor: alpha(c, 0.1) }]}>
      <Text style={[styles.p, { marginBottom: 0 }]}>{children}</Text>
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  return (
    <View style={{ padding: spacing.xl, alignItems: 'center' }}>
      <ActivityIndicator color={colors.accent} size="large" />
      {label ? <Text style={[styles.p, { color: colors.muted, marginTop: spacing.sm }]}>{label}</Text> : null}
    </View>
  );
}

/** État vide illustré. */
export function Empty({ emoji, title, text, children }: { emoji: string; title: string; text?: string; children?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Text style={{ fontSize: 44, marginBottom: spacing.sm }}>{emoji}</Text>
      <Text style={[styles.h2, { textAlign: 'center' }]}>{title}</Text>
      {text ? <Text style={[styles.p, { color: colors.muted, textAlign: 'center' }]}>{text}</Text> : null}
      {children}
    </View>
  );
}

export function Badge({ label, color = colors.accent }: { label: string; color?: string }) {
  const c = color.startsWith('#') && color.length === 7 ? color : colors.accent;
  return (
    <View style={[styles.badge, { borderColor: alpha(c, 0.5), backgroundColor: alpha(c, 0.14) }]}>
      <Text style={[styles.badgeText, { color: shade(c, 0.25) }]}>{label}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }, style]}>{children}</View>;
}

export function Divider({ style }: { style?: ViewStyle }) {
  return <View style={[{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.sm }, style]} />;
}

/** Barre d'onglets horizontale (défilante si besoin). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  // L'onglet choisi reste visible, même quand la barre dépasse de l'écran.
  const scroller = useRef<ScrollViewInstance>(null);
  const boxes = useRef<Record<string, { x: number; width: number }>>({});
  const width = useRef(0);
  const reveal = useCallback((v: string, animated: boolean) => {
    const b = boxes.current[v];
    if (b && width.current) scroller.current?.scrollTo({ x: Math.max(0, b.x - (width.current - b.width) / 2), animated });
  }, []);
  useEffect(() => reveal(value, true), [reveal, value]);
  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      onLayout={(e) => {
        width.current = e.nativeEvent.layout.width;
        reveal(value, false);
      }}
      contentContainerStyle={[styles.segmentBar, glass()]}
      style={{ flexGrow: 0 }}
    >
      {options.map((o) => {
        const on = value === o.value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onLayout={(e) => {
              boxes.current[o.value] = e.nativeEvent.layout;
              if (on) reveal(o.value, false);
            }}
            onPress={() => {
              if (!on) haptic();
              onChange(o.value);
            }}
            style={[styles.segment, on && { backgroundColor: colors.accent }]}
          >
            <Text style={[styles.segmentText, on && { color: colors.onAccent }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Checkbox({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => {
        haptic();
        onChange(!checked);
      }}
      style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginBottom: spacing.md }}
    >
      <View style={[styles.checkbox, checked && { backgroundColor: colors.accent, borderColor: colors.accent }]}>
        {checked ? <Text style={{ color: colors.onAccent, fontWeight: '900' }}>✓</Text> : null}
      </View>
      <View style={{ flex: 1 }}>{typeof children === 'string' ? <Text style={[styles.p, { marginBottom: 0 }]}>{children}</Text> : children}</View>
    </Pressable>
  );
}

/** Pastille de rôle (admin / modo). */
export function RoleBadge({ role }: { role?: string | null }) {
  if (role === 'admin') return <Badge label="Patron" color="#f5a524" />;
  if (role === 'modo') return <Badge label="Barman" color="#7dd3fc" />;
  return null;
}

/** Avatar rond d'un utilisateur : initiales sur une couleur stable, point vert si en ligne. */
export function UserAvatar({ name, size = 40, online, photoUrl }: { name: string; size?: number; online?: boolean; photoUrl?: string | null }) {
  const palette = ['#b4232c', '#c2410c', '#a16207', '#1f6f4a', '#0e7490', '#6d28d9', '#be185d', '#7c2d12'];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const bg = palette[h % palette.length];
  const initials = name.replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
  return (
    <View style={{ width: size, height: size }}>
      <LinearGradient
        colors={[shade(bg, 0.25), bg]}
        style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}
      >
        {photoUrl ? (
          <Image source={{ uri: photoUrl.startsWith('/') ? `${getServerUrl()}${photoUrl}` : photoUrl }} style={{ width: size, height: size }} />
        ) : (
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.38 }}>{initials}</Text>
        )}
      </LinearGradient>
      {online !== undefined ? (
        <View
          style={{
            position: 'absolute', right: 0, bottom: 0, width: size * 0.3, height: size * 0.3, borderRadius: size,
            backgroundColor: online ? colors.success : colors.faint, borderWidth: 2, borderColor: colors.bg,
          }}
        />
      ) : null}
    </View>
  );
}

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Platform.OS === 'web' ? 'transparent' : colors.bg },
  scroll: { flexGrow: 1 },
  inner: { width: '100%', maxWidth: 780, alignSelf: 'center' },
  halo: { position: 'absolute', borderRadius: 999 },
  largeTitleRow: { flexDirection: 'row', alignItems: 'flex-end', marginBottom: spacing.lg, marginTop: spacing.sm, gap: spacing.sm },
  kicker: { color: colors.accent, fontSize: 13, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', marginBottom: 2, fontFamily: fonts.family },
  largeTitle: { color: colors.text, fontSize: 34, fontWeight: '800', letterSpacing: -0.8, fontFamily: fonts.family },
  card: {
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  h1: { color: colors.text, fontSize: 28, fontWeight: '800', letterSpacing: -0.6, marginBottom: spacing.md, fontFamily: fonts.family },
  h2: { color: colors.text, fontSize: 19, fontWeight: '700', letterSpacing: -0.3, marginBottom: spacing.sm, fontFamily: fonts.family },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md, marginBottom: spacing.sm, paddingHorizontal: 4 },
  section: { color: colors.muted, fontSize: 13, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: fonts.family },
  p: { color: colors.text, fontSize: 15, lineHeight: 22, marginBottom: spacing.sm, fontFamily: fonts.family },
  label: { color: colors.muted, fontSize: 13, marginBottom: 6, fontWeight: '600', marginLeft: 4, fontFamily: fonts.family },
  input: {
    backgroundColor: colors.field,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    color: colors.text,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
    fontSize: 16,
    fontFamily: fonts.family,
  },
  button: {
    borderRadius: radius.pill,
    paddingVertical: 14,
    paddingHorizontal: spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
    overflow: 'hidden',
    minHeight: 48,
  },
  primaryShadow: Platform.select({
    web: { boxShadow: '0 8px 24px rgba(245,165,36,.28), inset 0 1px 0 rgba(255,255,255,.35)' } as ViewStyle,
    default: { elevation: 4, shadowColor: '#f5a524', shadowOpacity: 0.3, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  }) as ViewStyle,
  buttonSmall: { paddingVertical: 8, paddingHorizontal: spacing.lg, marginBottom: 0, minHeight: 36 },
  buttonText: { fontSize: 16, fontWeight: '700', letterSpacing: -0.2, fontFamily: fonts.family },
  iconButton: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  countBadge: { minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.saucisson, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, borderWidth: 1.5, borderColor: colors.bg },
  countBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  errorBox: { backgroundColor: 'rgba(180,35,44,0.18)', borderColor: 'rgba(239,68,68,0.45)', borderWidth: 1, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md },
  errorText: { color: '#fecaca', fontSize: 14, fontFamily: fonts.family },
  infoBox: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md },
  empty: { alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, alignSelf: 'flex-start' },
  badgeText: { fontSize: 12, fontWeight: '700', fontFamily: fonts.family },
  segmentBar: { gap: 4, padding: 4, borderRadius: radius.pill },
  segment: { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  segmentText: { color: colors.text, fontWeight: '600', fontSize: 14, fontFamily: fonts.family },
  checkbox: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
});
