import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, getServerUrl } from './api';

// Mode hors-ligne : la dernière réponse de chaque GET est gardée dans AsyncStorage.
// Si le réseau échoue, on affiche ces données avec la date de la sauvegarde (`offlineSince`).
const CACHE_PREFIX = 'bremus.cache.v1:';

/** Petit hachage (djb2) : sépare les caches par serveur et par compte sans stocker le jeton en clair. */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

async function cacheKey(path: string): Promise<string> {
  const token = (await AsyncStorage.getItem('bremus.token').catch(() => null)) ?? '';
  return `${CACHE_PREFIX}${hash(`${getServerUrl()}|${token}`)}:${path}`;
}

/** Efface toutes les réponses gardées pour le mode hors-ligne. */
export async function clearApiCache() {
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith(CACHE_PREFIX)));
}

/** Charge une ressource de l'API, avec rechargement manuel et repli hors-ligne. */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  /** Date (ISO) des données affichées quand elles viennent du cache hors-ligne, sinon null. */
  const [offlineSince, setOfflineSince] = useState<string | null>(null);
  const pathRef = useRef(path);

  const reload = useCallback(async () => {
    const p = pathRef.current;
    if (!p) return;
    setLoading(true);
    const key = await cacheKey(p);
    try {
      const result = await api<T>(p);
      if (pathRef.current === p) {
        setData(result);
        setError(null);
        setOfflineSince(null);
      }
      // Déconnecté entre-temps : la clé n'est plus la même, on n'écrit rien.
      void cacheKey(p)
        .then((k) => (k === key ? AsyncStorage.setItem(k, JSON.stringify({ at: new Date().toISOString(), data: result })) : undefined))
        .catch(() => undefined);
    } catch (e) {
      // Réseau injoignable (pas une erreur du serveur) : on ressort la dernière réponse connue.
      if (e instanceof ApiError && e.status === 0) {
        const cached = await AsyncStorage.getItem(key).catch(() => null);
        if (cached && pathRef.current === p) {
          try {
            const { at, data: old } = JSON.parse(cached) as { at: string; data: T };
            setData(old);
            setError(null);
            setOfflineSince(at);
            return;
          } catch {
            // cache illisible : on affiche l'erreur
          }
        }
      }
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    pathRef.current = path;
    void reload();
  }, [path, reload]);

  return { data, error, loading, reload, setData, offlineSince };
}

/** « Hors ligne — données du JJ/MM HH:MM » */
export function offlineLabel(iso: string): string {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  return `Hors ligne — données du ${two(d.getDate())}/${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`;
}
