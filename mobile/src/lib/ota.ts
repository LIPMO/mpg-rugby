// Mises à jour à distance de l'interface (Android) : le serveur du jeu publie le nouveau code,
// l'appli le télécharge en arrière-plan et l'applique au redémarrage, sans passer par le Play Store.
import * as Updates from 'expo-updates';
import { createElement, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, Text, View } from 'react-native';

const CHECK_INTERVAL = 30 * 60_000;
const SILENT_RELOAD_AFTER = 10 * 60_000;

const otaActive = () => Platform.OS !== 'web' && !__DEV__ && Updates.isEnabled;

let lastCheck = 0;
let checking = false;

async function checkAndFetch() {
  if (!otaActive() || checking || Date.now() - lastCheck < CHECK_INTERVAL) return;
  checking = true;
  lastCheck = Date.now();
  try {
    const res = await Updates.checkForUpdateAsync();
    if (res.isAvailable) await Updates.fetchUpdateAsync();
  } catch {
    // Pas de réseau ou serveur indisponible : on réessaiera plus tard.
  } finally {
    checking = false;
  }
}

/** Vérifie les mises à jour au lancement et au retour au premier plan (au plus toutes les 30 min).
 *  Si une mise à jour est prête et que l'appli est restée longtemps en arrière-plan, elle est appliquée au retour. */
export function useOtaUpdates() {
  const { isUpdatePending } = Updates.useUpdates();
  const pending = useRef(false);
  const backgroundSince = useRef<number | null>(null);
  useEffect(() => {
    pending.current = isUpdatePending;
  }, [isUpdatePending]);

  useEffect(() => {
    if (!otaActive()) return;
    checkAndFetch();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        backgroundSince.current = Date.now();
      } else if (state === 'active') {
        const away = backgroundSince.current ? Date.now() - backgroundSince.current : 0;
        backgroundSince.current = null;
        if (pending.current && away > SILENT_RELOAD_AFTER) {
          Updates.reloadAsync().catch(() => {});
          return;
        }
        checkAndFetch();
      }
    });
    return () => sub.remove();
  }, []);

  return {
    ready: otaActive() && isUpdatePending,
    restart: () => Updates.reloadAsync().catch(() => {}),
  };
}

/** Bandeau « Nouvelle version prête — Redémarrer » (rien sur le web ni sans mise à jour en attente). */
export function OtaBanner() {
  const { isUpdatePending } = Updates.useUpdates();
  const [hidden, setHidden] = useState(false);
  if (!otaActive() || !isUpdatePending || hidden) return null;
  return createElement(
    View,
    {
      style: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        margin: 12,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 18,
        backgroundColor: 'rgba(245,165,36,0.16)',
        borderWidth: 1,
        borderColor: 'rgba(255,207,122,0.35)',
      },
    },
    createElement(Text, { style: { flex: 1, color: '#fbf1e3', fontSize: 14, fontWeight: '600' } }, '✨ Nouvelle version prête'),
    createElement(
      Pressable,
      {
        onPress: () => Updates.reloadAsync().catch(() => {}),
        accessibilityRole: 'button',
        style: { backgroundColor: '#f5a524', borderRadius: 999, paddingVertical: 7, paddingHorizontal: 14 },
      },
      createElement(Text, { style: { color: '#2a1607', fontWeight: '800', fontSize: 13 } }, 'Redémarrer'),
    ),
    createElement(
      Pressable,
      { onPress: () => setHidden(true), accessibilityLabel: 'Plus tard', hitSlop: 10 },
      createElement(Text, { style: { color: '#c9b49c', fontSize: 16 } }, '✕'),
    ),
  );
}
