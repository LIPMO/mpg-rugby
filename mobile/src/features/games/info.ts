// Les jeux de comptoir : nom, règle, unité du score.
import type { GameId } from '../../lib/types-play';

export interface GameInfo {
  id: GameId;
  emoji: string;
  name: string;
  /** Nom court pour les petites cases. */
  short: string;
  tagline: string;
  unit: (n: number) => string;
  rules: string[];
}

const plural = (one: string, many: string) => (n: number) => (n > 1 ? many : one);

export const GAME_INFO: Record<GameId, GameInfo> = {
  transfo: {
    id: 'transfo',
    emoji: '🎯',
    name: 'La transformation',
    short: 'Transfo',
    tagline: 'Vise, dose, et laisse faire le vent.',
    unit: plural('point', 'points'),
    rules: [
      'Touche une première fois pour choisir la direction, une deuxième pour doser la puissance.',
      'Le vent pousse le ballon : vise à côté des perches pour compenser.',
      'Entre les perches : 2 points. En plein milieu : 3 points.',
      'Trois ratés et c’est la douche. Ça va de plus en plus vite.',
    ],
  },
  saucisson: {
    id: 'saucisson',
    emoji: '🔪',
    name: 'La découpe du saucisson',
    short: 'Saucisson',
    tagline: 'Dix tranches, au millimètre.',
    unit: plural('point', 'points'),
    rules: [
      'Le saucisson avance sous le couteau : touche au bon moment pour couper la bonne épaisseur.',
      'Un repère t’aide sur la première tranche de chaque série, ensuite c’est à l’œil.',
      'Tranche parfaite : 100 points. Dix tranches, donc 1 000 au maximum.',
    ],
  },
  quiz: {
    id: 'quiz',
    emoji: '🧠',
    name: 'Le quiz du comptoir',
    short: 'Quiz',
    tagline: 'Soixante secondes sur les joueurs du Top 14.',
    unit: plural('bonne réponse', 'bonnes réponses'),
    rules: [
      'Reconnais le joueur, son club, son poste ou son pays.',
      'Une bonne réponse : 1 point. Une erreur : 3 secondes de moins.',
      'Ça commence avec les stars, ça finit avec les vrais connaisseurs.',
    ],
  },
};

export const GAME_IDS = Object.keys(GAME_INFO) as GameId[];
