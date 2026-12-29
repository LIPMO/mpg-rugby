// Version web installable (PWA) : service worker + bouton « Installer l'application ».
// Chrome / Edge (PC et Android) proposent alors d'installer Mon Brémus comme une vraie appli.
import { Platform } from 'react-native';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<(available: boolean) => void>();

export function installPwa() {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    const register = () => void navigator.serviceWorker.register('/jouer/sw.js', { scope: '/jouer/' }).catch(() => undefined);
    // L'appli se charge en plusieurs morceaux : la page est souvent déjà prête à ce moment-là.
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register);
  }
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
    listeners.forEach((fn) => fn(true));
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    listeners.forEach((fn) => fn(false));
  });
}

/** Déjà lancé comme appli installée (PWA ou TWA) ? */
export function isStandalone(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  return window.matchMedia?.('(display-mode: standalone)').matches || document.referrer.startsWith('android-app://');
}

export function canInstall() {
  return deferred !== null;
}

export function onInstallAvailable(fn: (available: boolean) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  await e.prompt();
  const { outcome } = await e.userChoice;
  listeners.forEach((fn) => fn(false));
  return outcome === 'accepted';
}
