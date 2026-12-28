// Client HTTP vers le serveur Mon Brémus.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const SERVER_KEY = 'bremus.serverUrl';
const TOKEN_KEY = 'bremus.token';
const ONBOARDED_KEY = 'bremus.onboarded';
/** Retenus pour le compte connecté, effacés à la déconnexion. */
export const PERSONAL_KEYS = { teamName: 'bremus.teamName', devKey: 'bremus.devKey' } as const;

let serverUrl = '';
let token: string | null = null;
let onUnauthorized: (() => void) | null = null;

/** Serveur officiel, proposé d'office dans l'appli Android. */
export const OFFICIAL_SERVER = 'https://bremus.online';

/** Adresse par défaut : variable EXPO_PUBLIC_API_URL, sinon (web) l'adresse du site lui-même, sinon le serveur officiel. */
export function defaultServerUrl(): string {
  const env = process.env.EXPO_PUBLIC_API_URL;
  if (env) return env.replace(/\/$/, '');
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const { origin, port } = window.location;
    // En développement web (port 8081 d'Expo), le serveur tourne en général sur le port 3000.
    if (port === '8081') return origin.replace(':8081', ':3000');
    return origin;
  }
  return OFFICIAL_SERVER;
}

export function normalizeServerUrl(input: string): string {
  let url = input.trim().replace(/\/+$/, '');
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url;
}

export async function loadStoredState() {
  const [s, t, o] = await Promise.all([
    AsyncStorage.getItem(SERVER_KEY),
    AsyncStorage.getItem(TOKEN_KEY),
    AsyncStorage.getItem(ONBOARDED_KEY),
  ]);
  // Un seul serveur : bremus.online (sur le web, le site lui-même). Une ancienne adresse enregistrée
  // est remplacée, et la session qui allait avec est oubliée.
  serverUrl = defaultServerUrl();
  token = s && normalizeServerUrl(s) !== serverUrl ? null : t;
  if (s !== serverUrl) await AsyncStorage.setItem(SERVER_KEY, serverUrl);
  if (!token && t) await AsyncStorage.removeItem(TOKEN_KEY);
  return { serverUrl, token, onboarded: o === '1' };
}

export async function setServerUrl(url: string) {
  serverUrl = normalizeServerUrl(url);
  await AsyncStorage.setItem(SERVER_KEY, serverUrl);
  return serverUrl;
}

export function getServerUrl() {
  return serverUrl;
}

export async function setToken(t: string | null) {
  token = t;
  if (t) await AsyncStorage.setItem(TOKEN_KEY, t);
  else await AsyncStorage.removeItem(TOKEN_KEY);
}

export async function setOnboarded(done: boolean) {
  if (done) await AsyncStorage.setItem(ONBOARDED_KEY, '1');
  else await AsyncStorage.removeItem(ONBOARDED_KEY);
}

export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; adminKey?: string } = {}): Promise<T> {
  if (!serverUrl) throw new ApiError(0, "Aucune adresse de serveur configurée (Réglages → Serveur)");
  const sentToken = token;
  let res: Response;
  try {
    res = await fetch(`${serverUrl}/api${path}`, {
      method: options.method ?? 'GET',
      headers: {
        ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}),
        ...(options.adminKey ? { 'x-admin-key': options.adminKey } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, `Impossible de joindre le serveur (${serverUrl}). Vérifie ta connexion et l'adresse du serveur.`);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message = (data as { error?: string } | null)?.error ?? `Erreur ${res.status}`;
    // Une réponse en retard, envoyée avec un ancien jeton, ne déconnecte pas la session en cours.
    if (res.status === 401 && token && sentToken === token && !options.adminKey && path !== '/me/delete') onUnauthorized?.();
    throw new ApiError(res.status, message);
  }
  return data as T;
}

/** Teste qu'une adresse répond bien comme un serveur Mon Brémus. */
export async function testServer(url: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${normalizeServerUrl(url)}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    const data = (await res.json()) as { ok?: boolean };
    return data.ok === true;
  } catch {
    return false;
  }
}
