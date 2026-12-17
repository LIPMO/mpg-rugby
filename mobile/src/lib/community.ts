// Compteurs de la communauté (messages privés, demandes d'amis, Le Bar), relevés toutes les 20 s.
import { useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import { api } from './api';
import type { CommunitySummary } from './types-community';
import type { User } from './types';

const EMPTY: CommunitySummary = { dmUnread: 0, friendRequests: 0, chatUnread: 0 };
let summary: CommunitySummary = EMPTY;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let running = 0;

function emit(next: CommunitySummary) {
  if (next.dmUnread === summary.dmUnread && next.friendRequests === summary.friendRequests && next.chatUnread === summary.chatUnread) return;
  summary = next;
  for (const l of listeners) l();
}

/** Relève les compteurs tout de suite. */
export async function refreshCommunity() {
  try {
    const s = await api<CommunitySummary>('/notifications/summary');
    emit({ dmUnread: s.dmUnread ?? 0, friendRequests: s.friendRequests ?? 0, chatUnread: s.chatUnread ?? 0 });
  } catch {
    // serveur pas encore à jour ou hors ligne : on garde les derniers compteurs
  }
}

/** Démarre la relève périodique ; renvoie la fonction d'arrêt. */
export function startCommunityPolling() {
  running++;
  if (!timer) {
    void refreshCommunity();
    timer = setInterval(() => {
      if (Platform.OS === 'web' && typeof document !== 'undefined' && document.hidden) return;
      if (AppState.currentState !== 'active' && Platform.OS !== 'web') return;
      void refreshCommunity();
    }, 20_000);
  }
  return () => {
    running--;
    if (running <= 0 && timer) {
      clearInterval(timer);
      timer = null;
      emit(EMPTY);
    }
  };
}

/** Met un compteur à zéro localement (ex. en ouvrant Le Bar). */
export function clearCounter(key: keyof CommunitySummary) {
  emit({ ...summary, [key]: 0 });
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useCommunity(): CommunitySummary {
  return useSyncExternalStore(subscribe, () => summary, () => summary);
}

export function isStaff(user: User | null | undefined, permission?: string): boolean {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'modo') return true;
  return !!permission && !!user.permissions?.includes(permission);
}

export function isMuted(user: User | null | undefined): boolean {
  return !!user?.mutedUntil && new Date(user.mutedUntil).getTime() > Date.now();
}

/** « il y a 5 min », « hier », etc. */
export function ago(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = Date.now() - new Date(iso).getTime();
  const m = Math.round(d / 60000);
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `il y a ${h} h`;
  const j = Math.round(h / 24);
  if (j === 1) return 'hier';
  if (j < 30) return `il y a ${j} j`;
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const y = new Date();
  y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Aujourd'hui";
  if (d.toDateString() === y.toDateString()) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}
