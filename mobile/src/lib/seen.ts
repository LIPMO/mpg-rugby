// Mémorise le dernier message lu au Comptoir de chaque ligue (pastille « nouveaux messages »).
import AsyncStorage from '@react-native-async-storage/async-storage';

const key = (leagueId: number) => `bremus.seen.${leagueId}`;

export async function getSeen(leagueId: number): Promise<number> {
  return Number((await AsyncStorage.getItem(key(leagueId))) ?? 0);
}

export async function setSeen(leagueId: number, messageId: number) {
  if (messageId > (await getSeen(leagueId))) await AsyncStorage.setItem(key(leagueId), String(messageId));
}

export async function getSeenMap(ids: number[]): Promise<Record<number, number>> {
  const entries = await Promise.all(ids.map(async (id) => [id, await getSeen(id)] as const));
  return Object.fromEntries(entries);
}
