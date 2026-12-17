// Partage d'un texte : feuille de partage Android (Share), navigator.share ou presse-papier sur le web.
import { Platform, Share } from 'react-native';

export type ShareOutcome = 'shared' | 'copied' | 'cancelled';

export async function shareText(text: string, title: string): Promise<ShareOutcome> {
  if (Platform.OS === 'web') {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav && typeof nav.share === 'function') {
      try {
        await nav.share({ title, text });
        return 'shared';
      } catch (e) {
        if ((e as Error).name === 'AbortError') return 'cancelled';
        // Partage refusé par le navigateur : on se rabat sur le presse-papier.
      }
    }
    if (nav?.clipboard?.writeText) {
      await nav.clipboard.writeText(text);
      return 'copied';
    }
    throw new Error('Ton navigateur ne permet ni le partage ni la copie automatique.');
  }
  const r = await Share.share({ message: text, title });
  return r.action === Share.dismissedAction ? 'cancelled' : 'shared';
}
