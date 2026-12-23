// Contenu du tutoriel : utilisé par l'assistant de 1er lancement et par l'écran « Tutoriel & règles ».
import { Text, View } from 'react-native';
import { CARD_INFO } from '../lib/rules';
import { colors, glass, radius, spacing } from '../lib/theme';
import type { CardId } from '../lib/types';

export interface TutorialStep {
  emoji: string;
  title: string;
  points: string[];
  /** Montré dès le premier lancement ; le reste se lit dans « Tutoriel & règles ». */
  intro?: boolean;
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    emoji: '🏉',
    title: 'Le principe',
    intro: true,
    points: [
      'Mon Brémus se joue entre potes sur le vrai Top 14 : ses joueurs, son calendrier, ses scores.',
      'Dans une ligue de 2 à 8 équipes, tu recrutes de vrais joueurs et tu alignes ton XV à chaque journée.',
      'Chaque semaine, tu affrontes une autre équipe en 1 contre 1.',
      'Les vrais scores décident de tes duels : le jeu en tire les essais, les points au pied et une note estimée pour chaque joueur.',
    ],
  },
  {
    emoji: '🎮',
    title: 'Jouer tout de suite',
    intro: true,
    points: [
      '⚡ Partie express : une ligue complète en dix secondes, contre des bots que tes potes remplaceront.',
      '⚔️ Duel express : compose un XV et joue le match dans la minute, dix fois par jour pour le classement.',
      '🔮 Pronos : devine les scores du week-end. Bon vainqueur 3 points, écart à 5 points près +2, score exact +5.',
      '🎯 Jeux de comptoir : la transformation, la découpe du saucisson et le quiz, avec un classement chaque semaine.',
    ],
  },
  {
    emoji: '🤫',
    title: "Le mercato à l'aveugle",
    intro: true,
    points: [
      'Tu as un budget de 500 pour recruter ton effectif (25 joueurs max).',
      'Tes enchères sont SECRÈTES : personne ne voit tes montants.',
      'À la fin du tour, la plus grosse enchère gagne le joueur. Le président clôt le tour, ou une horloge s’en charge.',
      'Un joueur n’appartient qu’à une seule équipe de la ligue. Perdu ? Retente au tour suivant !',
      'Pressé ? La draft express complète tous les effectifs d’un coup, au hasard et dans le budget de chacun.',
    ],
  },
  {
    emoji: '📋',
    title: 'La compo du week-end',
    intro: true,
    points: [
      'Avant le 1er coup d’envoi de la journée, aligne ton XV (n°1 à 15) et tes 8 remplaçants.',
      'Un titulaire ne joue pas, ou sa note est sous 4,5 ? Un remplaçant de la même ligne (avants ou trois-quarts) entre tout seul.',
      'Si tu oublies ta compo, celle d’avant est reprise, et les trous sont comblés avec tes joueurs disponibles.',
      'Pendant les matchs, suis ton duel en direct depuis l’accueil.',
    ],
  },
  {
    emoji: '⚡',
    title: 'Comment on marque',
    points: [
      'Essai réel = 5 pts • Transformation = 2 • Pénalité = 3 • Drop = 3.',
      'Essai virtuel (5 pts) : un joueur noté 7,5 ou plus, qui dépasse la moyenne défensive de la ligne adverse, marque un essai virtuel. Ça récompense le gros boulot des avants !',
    ],
  },
  {
    emoji: '🏆',
    title: 'Le classement',
    points: [
      'Victoire = 4 pts • Nul = 2 pts • Défaite = 0 pt.',
      'Bonus offensif : +1 si tu gagnes avec 3 essais d’écart ou plus.',
      'Bonus défensif : +1 si tu perds de 5 points ou moins.',
    ],
  },
  {
    emoji: '🃏',
    title: 'Les cartes bonus',
    points: [
      'Une seule carte par journée, à choisir avec ta compo.',
      'Les cartes sont révélées au coup d’envoi du 1er match.',
      'Si ton adversaire joue la même carte que toi, elles s’annulent et vous sont rendues.',
      'Chaque carte est utilisable 2 fois par saison.',
    ],
  },
  {
    emoji: '🤖',
    title: 'Les bots',
    points: [
      'Un bot est une équipe tenue par le jeu : il enchérit, compose son XV et joue ses cartes comme les autres.',
      'Un pote qui entre dans la ligue, même en cours de saison, prend la place d’un bot avec ses joueurs et ses points.',
      'Quitter une ligue en pleine saison ? Un bot reprend ton équipe, le classement reste juste.',
    ],
  },
  {
    emoji: '📱',
    title: 'Astuces de l’appli',
    points: [
      '🔔 La cloche de l’accueil rassemble tes résultats, le bilan de tes enchères et les offres d’échange.',
      '👤 Ton avatar, en haut à droite de l’accueil, ouvre les réglages et ton compte.',
      '📨 Pour inviter tes potes : bouton « Inviter » dans ta ligue → lien ou QR code, le code est rempli tout seul.',
      '🔍 La loupe retrouve n’importe quel joueur ou club du Top 14 ; le bouton ❔ explique chaque écran.',
      '📡 Pas de réseau au fond du stade ? Tu vois quand même les dernières données chargées.',
    ],
  },
];

export function CardsList() {
  return (
    <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
      {(Object.keys(CARD_INFO) as CardId[]).map((id) => (
        <View key={id} style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Text style={{ fontSize: 22 }}>{CARD_INFO[id].emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontWeight: '700' }}>{CARD_INFO[id].name}</Text>
            <Text style={{ color: colors.muted }}>{CARD_INFO[id].description}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export function StepView({ step }: { step: TutorialStep }) {
  return (
    <View>
      <Text style={{ fontSize: 52, textAlign: 'center', marginTop: spacing.lg, marginBottom: spacing.sm }}>{step.emoji}</Text>
      <Text style={{ color: colors.text, fontSize: 28, fontWeight: '900', textAlign: 'center', marginBottom: spacing.lg, letterSpacing: -0.4 }}>{step.title}</Text>
      <View style={[glass(), { borderRadius: radius.lg, padding: spacing.lg }]}>
        {step.points.map((p) => (
          <View key={p} style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm }}>
            <Text style={{ color: colors.accent, fontSize: 16 }}>●</Text>
            <Text style={{ color: colors.text, fontSize: 16, lineHeight: 23, flex: 1 }}>{p}</Text>
          </View>
        ))}
        {step.title.includes('cartes') ? <CardsList /> : null}
      </View>
    </View>
  );
}
