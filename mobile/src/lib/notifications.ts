// Notifications du téléphone (Android) — sans Firebase ni compte Google :
//  • rappels « compo à valider » programmés à l'avance (24 h et 2 h avant le 1er coup d'envoi) ;
//  • nouvelles du Comptoir (résultats, mercato, messages des potes) relevées en arrière-plan
//    toutes les ~15 min par Android (WorkManager), et à chaque ouverture de l'appli.
// Sur le web, rien n'est programmé (le navigateur ne garde pas l'appli active en arrière-plan).
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { api, loadStoredState } from './api';
import { getSeen } from './seen';
import { colors } from './theme';
import type { LeagueSummary, Message } from './types';

export const NOTIFS_SUPPORTED = Platform.OS === 'android';

const TASK_NAME = 'bremus-releve-nouvelles';
const CHANNEL_ID = 'bremus';
const PREFS_KEY = 'bremus.notifPrefs';
const NOTIFIED_KEY = (leagueId: number) => `bremus.notified.${leagueId}`;
const REMINDER_HOURS = [24, 2];

export interface NotifPrefs {
  /** Rappels avant le coup d'envoi si la compo n'est pas validée. */
  lineup: boolean;
  /** Résultats, mercato, annonces du speaker. */
  news: boolean;
  /** Messages des autres managers dans le Comptoir. */
  chat: boolean;
}
export const DEFAULT_PREFS: NotifPrefs = { lineup: true, news: true, chat: true };

export async function getNotifPrefs(): Promise<NotifPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    return raw ? { ...DEFAULT_PREFS, ...JSON.parse(raw) } : DEFAULT_PREFS;
  } catch {
    return DEFAULT_PREFS;
  }
}

export async function setNotifPrefs(prefs: NotifPrefs) {
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  if (!prefs.lineup) await cancelLineupReminders();
  await syncNotifications().catch(() => undefined);
}

// ---------- Mise en place ----------

if (NOTIFS_SUPPORTED) {
  // Affiche aussi les notifications quand l'appli est ouverte.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  // La tâche d'arrière-plan doit être déclarée au chargement du module (portée globale).
  TaskManager.defineTask(TASK_NAME, async () => {
    try {
      const { token } = await loadStoredState();
      if (token) await syncNotifications();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

/** État de l'autorisation : 'granted', 'denied' ou 'undetermined'. */
export async function getPermission(): Promise<string> {
  if (!NOTIFS_SUPPORTED) return 'denied';
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

/**
 * Crée le canal Android, demande l'autorisation (Android 13+) et enregistre la relève en arrière-plan.
 * Appelée après la connexion : sans danger si elle est appelée plusieurs fois.
 */
export async function setupNotifications(): Promise<boolean> {
  if (!NOTIFS_SUPPORTED) return false;
  // Sur Android 13+, la demande d'autorisation n'apparaît qu'après la création d'un canal.
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Mon Brémus',
    description: 'Rappels de compo, résultats et messages du Comptoir',
    // eslint-disable-next-line import/namespace -- enum bien exporté (faux positif du linter)
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: colors.accent,
    vibrationPattern: [0, 200, 120, 200],
  });
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return false;

  try {
    const already = await TaskManager.isTaskRegisteredAsync(TASK_NAME);
    if (!already) await BackgroundTask.registerTaskAsync(TASK_NAME, { minimumInterval: 15 });
  } catch {
    // Arrière-plan indisponible (ex. Expo Go) : les rappels programmés fonctionnent quand même.
  }
  return true;
}

/** À la déconnexion : plus rien ne doit sonner pour ce compte. */
export async function clearNotifications() {
  if (!NOTIFS_SUPPORTED) return;
  await Notifications.cancelAllScheduledNotificationsAsync().catch(() => undefined);
  try {
    if (await TaskManager.isTaskRegisteredAsync(TASK_NAME)) await BackgroundTask.unregisterTaskAsync(TASK_NAME);
  } catch {
    /* rien */
  }
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('bremus.notified.'));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}

// ---------- Synchronisation ----------

let syncing: Promise<void> | null = null;

/** Relit les ligues sur le serveur et met à jour rappels + notifications de nouveautés. */
export function syncNotifications(): Promise<void> {
  if (!NOTIFS_SUPPORTED) return Promise.resolve();
  if (!syncing) syncing = doSync().finally(() => (syncing = null));
  return syncing;
}

async function doSync() {
  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') return;
  const prefs = await getNotifPrefs();
  const leagues = await api<LeagueSummary[]>('/leagues');
  await scheduleLineupReminders(leagues, prefs);
  if (prefs.news || prefs.chat) {
    for (const league of leagues) await notifyNewMessages(league, prefs);
  }
}

async function cancelLineupReminders() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => (n.content.data as { kind?: string } | null)?.kind === 'lineup')
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
}

async function scheduleLineupReminders(leagues: LeagueSummary[], prefs: NotifPrefs) {
  await cancelLineupReminders();
  if (!prefs.lineup) return;
  const now = Date.now();
  for (const l of leagues) {
    const m = l.next_match;
    if (!m || m.lineup_saved) continue;
    const kickoff = new Date(m.first_kickoff).getTime();
    for (const hours of REMINDER_HOURS) {
      const at = kickoff - hours * 3600_000;
      if (at <= now + 60_000) continue;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: hours >= 24 ? '🏉 Compo à valider pour demain' : '⏰ Coup d’envoi dans 2 h !',
          body: `${l.name} — J${m.gameweek} contre ${m.opponent}. Ton XV n’est pas encore validé.`,
          data: { kind: 'lineup', url: `/league/${l.id}` },
        },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at), channelId: CHANNEL_ID },
      });
    }
  }
}

async function notifyNewMessages(league: LeagueSummary, prefs: NotifPrefs) {
  const raw = await AsyncStorage.getItem(NOTIFIED_KEY(league.id));
  // Première fois qu'on voit cette ligue : on part d'ici, sans ressortir l'historique.
  if (raw === null) {
    await AsyncStorage.setItem(NOTIFIED_KEY(league.id), String(league.last_message_id));
    return;
  }
  // Ce qui a déjà été lu dans l'appli ne sonne pas.
  const lastNotified = Math.max(Number(raw) || 0, await getSeen(league.id));
  if (league.last_message_id <= lastNotified) return;

  const messages = await api<Message[]>(`/leagues/${league.id}/messages?after=${lastNotified}`);
  await AsyncStorage.setItem(NOTIFIED_KEY(league.id), String(league.last_message_id));

  const fresh = messages.filter((m) => !m.mine);
  const news = prefs.news ? fresh.filter((m) => m.kind === 'system') : [];
  const chat = prefs.chat ? fresh.filter((m) => m.kind === 'chat') : [];
  const url = `/league/${league.id}?tab=chat`;

  // Les annonces du speaker (résultats, mercato…) : une notification chacune, 3 maximum.
  for (const m of news.slice(-3)) {
    await Notifications.scheduleNotificationAsync({
      content: { title: `📣 ${league.name}`, body: m.body, data: { kind: 'news', url } },
      trigger: { channelId: CHANNEL_ID },
    });
  }
  if (chat.length === 1) {
    const m = chat[0];
    await Notifications.scheduleNotificationAsync({
      content: { title: `🍺 ${m.team_name ?? m.username ?? 'Un manager'} • ${league.name}`, body: m.body, data: { kind: 'chat', url } },
      trigger: { channelId: CHANNEL_ID },
    });
  } else if (chat.length > 1) {
    const authors = [...new Set(chat.map((m) => m.team_name ?? m.username ?? '?'))].slice(0, 3).join(', ');
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `🍺 ${chat.length} nouveaux messages • ${league.name}`,
        body: `Ça chambre au Comptoir : ${authors}`,
        data: { kind: 'chat', url },
      },
      trigger: { channelId: CHANNEL_ID },
    });
  }
}

/** Notification d'essai depuis les réglages. */
export async function sendTestNotification() {
  await Notifications.scheduleNotificationAsync({
    content: { title: '🏉 Essai transformé !', body: 'Les notifications de Mon Brémus fonctionnent.', data: { kind: 'test' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 2, channelId: CHANNEL_ID },
  });
}

/** Quand on touche une notification : renvoie l'écran à ouvrir. */
export function urlFromResponse(response: Notifications.NotificationResponse | null): string | null {
  const url = (response?.notification.request.content.data as { url?: unknown } | undefined)?.url;
  return typeof url === 'string' ? url : null;
}
