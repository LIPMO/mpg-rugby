// Contenu du tutoriel : utilisé par l'assistant de 1er lancement et par l'écran « Tutoriel & règles ».
import { Text, View } from 'react-native';
import { CARD_INFO } from '../lib/rules';
import { colors, glass, radius, spacing } from '../lib/theme';
import type { CardId } from '../lib/types';

export interface TutorialStep {
  emoji: string;
  title: string;
  points: string[];
}

export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    emoji: '🏉',
    title: 'Le principe',
    points: [
      'Mon Brémus est un jeu de rugby entre potes sur le Top 14.',
      'Tu crées (ou rejoins) une ligue privée de 2 à 8 managers.',
      'Chacun recrute de vrais joueurs du Top 14, puis aligne son XV chaque week-end.',
      'Les vrais scores du Top 14 décident de tes duels : le jeu en tire les essais, les points au pied et une note estimée pour chaque joueur.',
    ],
  },
  {
    emoji: '🤫',
    title: "1. Le mercato à l'aveugle",
    points: [
      'Tu as un budget de 500 pour recruter ton effectif (25 joueurs max).',
      "Tu poses des enchères SECRÈTES : personne ne voit tes montants.",
      'Quand le président de la ligue clôture le tour, la plus grosse enchère gagne le joueur.',
      'Un joueur n’appartient qu’à un seul manager dans la ligue. Perdu ? Retente au tour suivant !',
      'Recrute au moins 15 joueurs (idéalement 23 avec le banc) couvrant tous les postes.',
    ],
  },
  {
    emoji: '📋',
    title: '2. La compo du week-end',
    points: [
      'Avant le 1er coup d’envoi de la journée, aligne ton XV (n°1 à 15) + 8 remplaçants.',
      'Remplacement automatique : si un titulaire ne joue pas ou a une note < 4,5, un remplaçant de la même ligne (avants ou trois-quarts) prend sa place.',
      'Si tu oublies ta compo, celle de la journée précédente est reprise.',
    ],
  },
  {
    emoji: '⚡',
    title: '3. Comment on marque',
    points: [
      'Essai réel = 5 pts • Transformation = 2 • Pénalité = 3 • Drop = 3.',
      'Essai virtuel (5 pts) : un joueur noté 7,5 ou plus, qui dépasse la moyenne défensive de la ligne adverse, marque un essai virtuel. Ça récompense le gros boulot des avants !',
      'Chaque semaine tu affrontes un autre manager en 1 contre 1, sur un championnat aller-retour.',
    ],
  },
  {
    emoji: '🏆',
    title: '4. Le classement',
    points: [
      'Victoire = 4 pts • Nul = 2 pts • Défaite = 0 pt.',
      'Bonus offensif : +1 si tu gagnes avec 3 essais d’écart ou plus.',
      'Bonus défensif : +1 si tu perds de 5 points ou moins.',
    ],
  },
  {
    emoji: '🃏',
    title: '5. Les cartes bonus',
    points: [
      'Une seule carte par journée, à choisir avec ta compo.',
      'Les cartes sont révélées au coup d’envoi du 1er match.',
      'Si ton adversaire joue la même carte que toi, elles s’annulent et vous sont rendues.',
      'Chaque carte est utilisable 2 fois par saison.',
    ],
  },
  {
    emoji: '📱',
    title: 'Astuces de l’appli',
    points: [
      '🔔 La cloche de l’accueil rassemble tes résultats, le bilan de tes enchères et les offres d’échange.',
      '⏰ La carte « Prochaine échéance » te montre le compte à rebours avant le verrouillage de ta compo.',
      '📨 Pour inviter tes potes : bouton « Inviter » dans ta ligue → lien ou QR code, le code est rempli tout seul.',
      '🔍 La loupe retrouve n’importe quel joueur du Top 14 ; le bouton ❔ explique chaque écran.',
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
