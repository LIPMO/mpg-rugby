// Rafraîchissement régulier tant que l'écran est affiché (et l'onglet du navigateur visible).
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';
import { Platform } from 'react-native';

export function usePolling(fn: () => void, ms: number, enabled = true) {
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      const t = setInterval(() => {
        if (Platform.OS === 'web' && typeof document !== 'undefined' && document.hidden) return;
        latest.current();
      }, ms);
      return () => clearInterval(t);
    }, [ms, enabled]),
  );
}

/** Recharge en revenant sur l'écran (pas au premier affichage : useApi s'en charge). */
export function useReloadOnFocus(fn: () => void) {
  const latest = useRef(fn);
  const first = useRef(true);
  useEffect(() => {
    latest.current = fn;
  });
  useFocusEffect(
    useCallback(() => {
      if (first.current) first.current = false;
      else latest.current();
    }, []),
  );
}
