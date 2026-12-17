// Aide contextuelle : textes affichés par le bouton « ? » en haut des écrans principaux.
export interface HelpEntry {
  title: string;
  points: string[];
}

export type HelpScreen = 'home' | 'league' | 'notifications' | 'calendar' | 'search' | 'settings' | 'join';

export const HELP: Record<HelpScreen, HelpEntry> = {
  home: {
    title: 'L’accueil',
    points: [
      'Tes ligues sont listées ici, avec ce qui t’attend : compo à valider, enchères en cours, nouveaux messages.',
      'La carte « Prochaine échéance » affiche le compte à rebours avant le verrouillage de ta compo (ou la fin du tour de mercato).',
      '🔔 La cloche ouvre tes notifications ; la pastille indique combien tu n’as pas encore lues.',
      '🔍 La loupe cherche un joueur du Top 14 (nom ou club) ou une de tes ligues.',
      'Tire l’écran vers le bas pour rafraîchir.',
    ],
  },
  league: {
    title: 'L’écran de la ligue',
    points: [
      '🏆 Classement : points au tableau (victoire 4, nul 2, bonus offensif et défensif).',
      '💰 Mercato : enchères secrètes, la plus grosse l’emporte quand le président clôture le tour.',
      '📋 Compo : aligne ton XV et ton banc avant le premier coup d’envoi de la journée.',
      '🏉 Matchs : le calendrier et les feuilles de match de la ligue.',
      '🍺 Comptoir : le chat entre managers et le fil d’actu automatique.',
      '📨 Inviter : partage un lien ou un QR code pour faire venir tes potes (tant que le mercato initial est ouvert).',
    ],
  },
  notifications: {
    title: 'Les notifications',
    points: [
      'Résultats de tes matchs, bilan de tes enchères, offres d’échange… tout arrive ici.',
      'Touche une notification pour ouvrir l’écran concerné : elle passe en « lue ».',
      '« Tout marquer lu » remet la pastille de la cloche à zéro.',
    ],
  },
  calendar: {
    title: 'Le calendrier',
    points: [
      'Toutes les journées du Top 14, avec la date du premier coup d’envoi (= heure limite pour ta compo).',
      'Pour chaque journée : ton adversaire et ton score une fois la journée calculée.',
      'Touche un match joué pour voir la feuille de match, ou un match à venir pour préparer ta compo.',
    ],
  },
  search: {
    title: 'La recherche',
    points: [
      'Tape au moins 2 lettres : nom, prénom ou club (les accents ne comptent pas).',
      'Touche un joueur pour ouvrir sa fiche (notes, stats, qui le possède dans ta ligue).',
      'Tes ligues qui correspondent apparaissent aussi.',
    ],
  },
  settings: {
    title: 'Les réglages',
    points: [
      'Affichage : texte plus grand, couleur d’accent, animations réduites. Tout est gardé sur ce téléphone.',
      'Notifications : les rappels de compo envoyés par ton téléphone.',
      'Serveur : l’adresse du serveur de ton club. En changer te déconnecte.',
    ],
  },
  join: {
    title: 'Rejoindre une ligue',
    points: [
      'Un pote t’a envoyé un lien ou un QR code : le code d’invitation est déjà rempli.',
      'Choisis le nom de ton équipe et valide, tu arrives directement dans la ligue.',
      'Pas encore de compte ? Connecte-toi ou inscris-toi d’abord, on garde le code pour toi.',
    ],
  },
};
