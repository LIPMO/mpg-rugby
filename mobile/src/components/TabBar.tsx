// Barre d'onglets flottante en verre : Accueil, Jouer, Le Bar, Messages, Potes.
import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCommunity } from '../lib/community';
import { colors, fonts, glass } from '../lib/theme';
import { CountBadge, haptic, TAB_ROUTES } from './ui';

const TABS: { path: string; icon: string; label: string; key?: 'chatUnread' | 'dmUnread' | 'friendRequests' }[] = [
  { path: '/', icon: '🏠', label: 'Accueil' },
  { path: '/parties', icon: '🎮', label: 'Jouer' },
  { path: '/bar', icon: '🍻', label: 'Le Bar', key: 'chatUnread' },
  { path: '/messages', icon: '💬', label: 'Messages', key: 'dmUnread' },
  { path: '/potes', icon: '🤝', label: 'Potes', key: 'friendRequests' },
];

/** Clavier ouvert (Android) : la barre d'onglets s'efface pour laisser la place à la saisie. */
export function useKeyboardVisible() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const a = Keyboard.addListener('keyboardDidShow', () => setVisible(true));
    const b = Keyboard.addListener('keyboardDidHide', () => setVisible(false));
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  return visible;
}

/** Hauteur à réserver en bas d'un écran à saisie fixe (barre d'onglets flottante). */
export function useTabBarReserve() {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardVisible();
  return keyboard ? 8 : Math.max(insets.bottom, 10) + 6 + 70;
}

export function TabBar() {
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const counts = useCommunity();
  const keyboard = useKeyboardVisible();
  if (!TAB_ROUTES.includes(path) || keyboard) return null;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: Math.max(insets.bottom, 10) + 6, alignItems: 'center' }}>
      <View
        accessibilityRole="tablist"
        style={[
          glass(true),
          {
            flexDirection: 'row',
            borderRadius: 30,
            padding: 6,
            gap: 2,
            width: '94%',
            maxWidth: 520,
            justifyContent: 'space-between',
          },
          Platform.OS === 'web' ? ({ backgroundColor: 'rgba(36,24,17,0.93)', backdropFilter: 'blur(14px) saturate(160%)', WebkitBackdropFilter: 'blur(14px) saturate(160%)' } as object) : { backgroundColor: 'rgba(38,26,19,0.94)' },
        ]}
      >
        {TABS.map((t) => {
          const on = path === t.path;
          const n = t.key ? counts[t.key] : 0;
          return (
            <Pressable
              key={t.path}
              accessibilityRole="tab"
              accessibilityLabel={n ? `${t.label}, ${n} nouveau${n > 1 ? 'x' : ''}` : t.label}
              accessibilityState={{ selected: on }}
              onPress={() => {
                if (on) return;
                haptic();
                router.navigate(t.path as never);
              }}
              style={({ pressed }) => [
                {
                  flex: 1,
                  alignItems: 'center',
                  paddingVertical: 7,
                  borderRadius: 24,
                  backgroundColor: on ? 'rgba(245,165,36,0.18)' : 'transparent',
                  transform: [{ scale: pressed ? 0.94 : 1 }],
                },
              ]}
            >
              <View>
                <Text style={{ fontSize: 20, opacity: on ? 1 : 0.75 }}>{t.icon}</Text>
                {n ? <CountBadge n={n} style={{ position: 'absolute', top: -5, right: -12 }} /> : null}
              </View>
              <Text
                numberOfLines={1}
                style={{ color: on ? colors.amberSoft : colors.muted, fontSize: 11, fontWeight: on ? '800' : '600', marginTop: 2, fontFamily: fonts.family }}
              >
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
