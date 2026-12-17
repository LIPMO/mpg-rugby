// Identité visuelle Mon Brémus (thème sombre)
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

export const colors = {
  bg: '#0f172a',
  card: '#1e293b',
  cardAlt: '#273449',
  border: '#334155',
  accent: '#38bdf8',
  success: '#22c55e',
  danger: '#dc2626',
  warning: '#f59e0b',
  gold: '#eab308',
  text: '#f1f5f9',
  muted: '#94a3b8',
  faint: '#64748b',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 };
export const radius = { sm: 6, md: 10, lg: 16 };

// ---------------------------------------------------------------------------
// Réglages d'affichage (taille du texte, couleur d'accent, animations réduites).
// Stockés dans AsyncStorage. `colors.accent` est modifié sur place : tous les écrans qui lisent
// `colors.accent` au rendu prennent la nouvelle couleur. Les écrans qui veulent se redessiner
// tout de suite utilisent le hook `useDisplaySettings()`.
// ---------------------------------------------------------------------------

export const DEFAULT_ACCENT = '#38bdf8';

/** Les 4 couleurs d'accent proposées dans les réglages. */
export const ACCENT_CHOICES: { value: string; label: string }[] = [
  { value: DEFAULT_ACCENT, label: 'Ciel' },
  { value: '#22c55e', label: 'Pelouse' },
  { value: '#f97316', label: 'Mandarine' },
  { value: '#e879f9', label: 'Fuchsia' },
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
