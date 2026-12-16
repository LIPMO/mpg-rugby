// Règles du jeu Mon Brémus — constantes partagées.

export const POSITIONS = ['PIL', 'TAL', '2L', '3L', 'DM', 'DO', 'CEN', 'AIL', 'ARR'] as const;
export type Position = (typeof POSITIONS)[number];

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

/** Les deux « lignes » du jeu : avants (n°1 à 8) et trois-quarts (n°9 à 15). */
export type Line = 'AV' | 'TQ';

export function lineOfPosition(p: Position): Line {
  return p === 'PIL' || p === 'TAL' || p === '2L' || p === '3L' ? 'AV' : 'TQ';
}

export function lineOfSlot(slot: number): Line {
  return slot <= 8 ? 'AV' : 'TQ';
}

/** Postes acceptés pour chaque numéro de maillot du XV de départ (16 à 23 = banc, tout poste accepté). */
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

export const STARTER_SLOTS = Array.from({ length: 15 }, (_, i) => i + 1);
export const BENCH_SLOTS = Array.from({ length: 8 }, (_, i) => i + 16);
export const ALL_SLOTS = [...STARTER_SLOTS, ...BENCH_SLOTS];

export const CARDS = ['chistera', 'bus', 'carton_orange', 'coaching_50', 'troisieme_mi_temps'] as const;
export type Card = (typeof CARDS)[number];

export const CARD_INFO: Record<Card, { name: string; description: string }> = {
  chistera: {
    name: 'La Chistera',
    description: 'Double tous les points de ta charnière (n°9 et n°10) sur la journée.',
  },
  bus: {
    name: "Le Bus devant l'en-but",
    description: "+1,0 à ta moyenne défensive (avants et trois-quarts) pour bloquer les essais virtuels adverses.",
  },
  carton_orange: {
    name: 'Le Carton Orange',
    description: "-1,5 sur la note du joueur adverse le mieux noté du week-end.",
  },
  coaching_50: {
    name: 'Le Coaching de la 50e',
    description: 'Ton seuil de remplacement automatique passe de 4,5 à 5,5.',
  },
  troisieme_mi_temps: {
    name: 'La Troisième Mi-Temps',
    description: '+1 point de bonus au classement en cas de victoire.',
  },
};

export const RULES = {
  /** Points marqués */
  TRY_POINTS: 5,
  CONVERSION_POINTS: 2,
  PENALTY_POINTS: 3,
  DROP_POINTS: 3,
  /** Essai virtuel : note minimale, et la note doit être strictement supérieure à la moyenne défensive adverse de la même ligne. */
  VIRTUAL_TRY_MIN_RATING: 7.5,
  /** Remplacement automatique */
  SUB_THRESHOLD: 4.5,
  SUB_THRESHOLD_COACHING: 5.5,
  /** Note comptée dans la moyenne défensive pour un titulaire absent et non remplacé. */
  ABSENT_RATING: 2.5,
  /** Cartes */
  BUS_BONUS: 1.0,
  CARTON_ORANGE_MALUS: 1.5,
  /** Classement */
  WIN_POINTS: 4,
  DRAW_POINTS: 2,
  LOSS_POINTS: 0,
  OFFENSIVE_BONUS_TRY_GAP: 3,
  DEFENSIVE_BONUS_MAX_GAP: 5,
  /** Ligue */
  DEFAULT_BUDGET: 500,
  MAX_ROSTER: 25,
  MIN_ROSTER_TO_PLAY: 15,
  DEFAULT_MAX_MEMBERS: 8,
  DEFAULT_CARDS_PER_SEASON: 2,
  RELEASE_REFUND_RATIO: 0.5,
};
