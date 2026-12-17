// Identité visuelle Mon Brémus : « Le Comptoir » (voir docs/DESIGN.md).
// Bois sombre, lumière ambrée, verre dépoli façon Apple.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform, type ViewStyle } from 'react-native';
import { useSyncExternalStore } from 'react';

export const colors = {
  bg: '#120c09',
  bg2: '#1c120d',
  header: '#1a110c',
  card: 'rgba(255,240,220,0.07)',
  cardAlt: 'rgba(255,240,220,0.12)',
  border: 'rgba(255,230,200,0.14)',
  borderStrong: 'rgba(255,230,200,0.26)',
  field: 'rgba(0,0,0,0.28)',
  accent: '#f5a524',
  amber: '#f5a524',
  amberSoft: '#ffcf7a',
  onAccent: '#2a1607',
  saucisson: '#b4232c',
  rose: '#e8a0a0',
  table: '#1f6f4a',
  tableLine: '#e8f1ea',
  success: '#4ade80',
  danger: '#ef4444',
  warning: '#fbbf24',
  gold: '#f5c451',
  text: '#fbf1e3',
  muted: '#c9b49c',
  faint: '#8a7562',
  overlay: 'rgba(10,6,4,0.72)',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 12, md: 18, lg: 22, pill: 999 };

export const fonts = {
  family: Platform.select({
    web: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", Inter, "Segoe UI", Roboto, sans-serif',
    default: undefined,
  }),
};

/** Éclaircit / assombrit une couleur hexadécimale (#rrggbb). amount entre -1 et 1. */
export function shade(hex: string, amount: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount)),
  );
  return `#${ch.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

/** Couleur avec transparence (#rrggbb + alpha 0–1). */
export function alpha(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  return `#${m[1]}${Math.round(a * 255).toString(16).padStart(2, '0')}`;
}

/** Matière « verre » : sur le web le flou d'arrière-plan, sur Android un voile chaud. */
export function glass(strong = false): ViewStyle {
  const base: ViewStyle = {
    backgroundColor: Platform.OS === 'web' ? (strong ? colors.cardAlt : colors.card) : strong ? 'rgba(58,40,30,0.78)' : 'rgba(46,31,23,0.72)',
    borderWidth: 1,
    borderColor: colors.border,
  };
  if (Platform.OS === 'web') {
    Object.assign(base, {
      backdropFilter: 'blur(24px) saturate(160%)',
      WebkitBackdropFilter: 'blur(24px) saturate(160%)',
      boxShadow: '0 10px 40px rgba(0,0,0,.35), inset 0 1px 0 rgba(255,255,255,.08)',
    });
  } else {
    Object.assign(base, { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 6 });
  }
  return base;
}

/** Fond des fenêtres posées sur un voile sombre (sheets, modales). */
export function panel(): ViewStyle {
  return { ...glass(true), backgroundColor: Platform.OS === 'web' ? 'rgba(40,27,19,0.86)' : '#24170f' };
}

// ---------------------------------------------------------------------------
// Réglages d'affichage (taille du texte, couleur d'accent, animations réduites).
// Stockés dans AsyncStorage. `colors.accent` est modifié sur place : tous les écrans qui lisent
// `colors.accent` au rendu prennent la nouvelle couleur. Les écrans qui veulent se redessiner
// tout de suite utilisent le hook `useDisplaySettings()`.
// ---------------------------------------------------------------------------

export const DEFAULT_ACCENT = '#f5a524';

/** Les 4 couleurs d'accent proposées dans les réglages. */
export const ACCENT_CHOICES: { value: string; label: string }[] = [
  { value: DEFAULT_ACCENT, label: 'Ambre' },
  { value: '#f0616d', label: 'Saucisson' },
  { value: '#34d399', label: 'Table' },
  { value: '#7dd3fc', label: 'Pastis' },
];

export type TextSize = 'normal' | 'large';

export interface DisplaySettings {
  textSize: TextSize;
  accent: string;
  reduceMotion: boolean;
}

export const DEFAULT_DISPLAY: DisplaySettings = { textSize: 'normal', accent: DEFAULT_ACCENT, reduceMotion: false };

/** Coefficient appliqué aux tailles de police en mode « grand texte ». */
export const LARGE_TEXT_SCALE = 1.18;

const DISPLAY_KEY = 'bremus.display';
let display: DisplaySettings = { ...DEFAULT_DISPLAY };
const listeners = new Set<() => void>();
const appliers = new Set<(s: DisplaySettings) => void>();

export function getDisplaySettings(): DisplaySettings {
  return display;
}

/** Facteur de taille du texte (1 ou LARGE_TEXT_SCALE). */
export function fontScale(): number {
  return display.textSize === 'large' ? LARGE_TEXT_SCALE : 1;
}

/** Taille de police adaptée au réglage « taille du texte ». */
export function fs(size: number): number {
  return Math.round(size * fontScale());
}

/** Enregistre une fonction appelée à chaque changement (ex. mise à l'échelle des styles communs). */
export function onDisplayApply(fn: (s: DisplaySettings) => void) {
  appliers.add(fn);
  fn(display);
  return () => appliers.delete(fn);
}

function apply(next: DisplaySettings) {
  display = next;
  colors.accent = next.accent;
  for (const fn of appliers) {
    try {
      fn(next);
    } catch {
      // un applicateur défaillant ne doit pas bloquer les autres
    }
  }
  for (const l of listeners) l();
}

/** Charge les réglages enregistrés (à appeler une fois au démarrage). */
export async function loadDisplaySettings(): Promise<DisplaySettings> {
  try {
    const raw = await AsyncStorage.getItem(DISPLAY_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<DisplaySettings>;
      apply({
        textSize: saved.textSize === 'large' ? 'large' : 'normal',
        accent: ACCENT_CHOICES.some((c) => c.value === saved.accent) ? (saved.accent as string) : DEFAULT_ACCENT,
        reduceMotion: saved.reduceMotion === true,
      });
    }
  } catch {
    // réglages illisibles : on garde les valeurs par défaut
  }
  return display;
}

export async function setDisplaySettings(patch: Partial<DisplaySettings>) {
  apply({ ...display, ...patch });
  await AsyncStorage.setItem(DISPLAY_KEY, JSON.stringify(display)).catch(() => undefined);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Réglages d'affichage courants ; le composant se redessine quand ils changent. */
export function useDisplaySettings(): DisplaySettings {
  return useSyncExternalStore(subscribe, getDisplaySettings, getDisplaySettings);
}
