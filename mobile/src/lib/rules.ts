import { colors } from './theme';
import type { CardId, Position } from './types';

export const POSITION_LABELS: Record<Position, string> = {
  PIL: 'Pilier',
  TAL: 'Talonneur',
  '2L': '2e ligne',
  '3L': '3e ligne',
  DM: 'Demi de mêlée',
  DO: "Demi d'ouverture",
  CEN: 'Centre',
  AIL: 'Ailier',
  ARR: 'Arrière',
};

export const POSITIONS = Object.keys(POSITION_LABELS) as Position[];

/** Postes acceptés par numéro (identique au serveur). Banc 16–23 : tout poste. */
export const SLOT_POSITIONS: Record<number, Position[]> = {
  1: ['PIL'],
  2: ['TAL', 'PIL'],
  3: ['PIL'],
  4: ['2L', '3L'],
  5: ['2L', '3L'],
  6: ['3L', '2L'],
  7: ['3L', '2L'],
  8: ['3L', '2L'],
  9: ['DM'],
  10: ['DO', 'CEN', 'ARR'],
  11: ['AIL', 'ARR', 'CEN'],
  12: ['CEN', 'DO', 'AIL'],
  13: ['CEN', 'DO', 'AIL'],
  14: ['AIL', 'ARR', 'CEN'],
  15: ['ARR', 'AIL', 'DO'],
};

export const SLOT_NAMES: Record<number, string> = {
  1: 'Pilier gauche', 2: 'Talonneur', 3: 'Pilier droit', 4: '2e ligne', 5: '2e ligne', 6: 'Flanker', 7: 'Flanker',
  8: 'N°8', 9: 'Demi de mêlée', 10: 'Ouvreur', 11: 'Ailier gauche', 12: 'Premier centre', 13: 'Second centre',
  14: 'Ailier droit', 15: 'Arrière',
};

export const CARD_INFO: Record<CardId, { name: string; emoji: string; description: string }> = {
  chistera: { name: 'La Chistera', emoji: '🌀', description: 'Double tous les points de ta charnière (n°9 et n°10) sur la journée.' },
  bus: { name: "Le Bus devant l'en-but", emoji: '🚌', description: '+1,0 à ta moyenne défensive pour bloquer les essais virtuels adverses.' },
  carton_orange: { name: 'Le Carton Orange', emoji: '🟧', description: '-1,5 sur la note du joueur adverse le mieux noté du week-end.' },
  coaching_50: { name: 'Le Coaching de la 50e', emoji: '📋', description: 'Ton seuil de remplacement automatique passe de 4,5 à 5,5.' },
  troisieme_mi_temps: { name: 'La Troisième Mi-Temps', emoji: '🍻', description: '+1 point de bonus au classement si tu gagnes.' },
};

export function playerName(p: { first_name: string; last_name: string }) {
  return `${p.first_name.charAt(0)}. ${p.last_name}`;
}

export function formatDate(iso: string) {
  const d = new Date(iso);
  return d.toLocaleString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export const STATUS_LABEL: Record<'mercato' | 'season' | 'finished', { label: string; color: string }> = {
  mercato: { label: 'Mercato', color: '#f5a524' },
  season: { label: 'Saison en cours', color: '#4ade80' },
  finished: { label: 'Terminée', color: '#c9b49c' },
};

/** Couleur d'une note de match (vert ≥ 7,5 = essai virtuel possible, rouge < 4,5 = remplacé). */
/** Note ou moyenne à la française : « 6,5 ». */
export const dec = (n: number) => n.toFixed(1).replace('.', ',');

export function ratingColor(r: number | null | undefined) {
  if (r == null) return colors.faint;
  if (r >= 7.5) return colors.success;
  if (r >= 6) return colors.accent;
  if (r >= 4.5) return colors.warning;
  return colors.danger;
}
