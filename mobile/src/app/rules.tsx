// Tutoriel & règles, consultable à tout moment
import { View } from 'react-native';
import { Card, P, Screen } from '../components/ui';
import { StepView, TUTORIAL_STEPS } from '../features/tutorial';
import { spacing } from '../lib/theme';

export default function Rules() {
  return (
    <Screen>
      {TUTORIAL_STEPS.map((s) => (
        <View key={s.title} style={{ marginBottom: spacing.lg }}>
          <StepView step={s} />
        </View>
      ))}
      <Card>
        <P>🔄 Remplaçants : un titulaire absent ou noté sous 4,5 est remplacé par le meilleur remplaçant de la même ligne (avants / trois-quarts) qui a joué — pour une mauvaise note, seulement si le remplaçant a fait mieux.</P>
        <P>🗓️ Selon le nombre d’équipes et de journées restantes, on s’affronte en matchs simples, en aller-retour ou en plusieurs tours, jusqu’à la fin du Top 14.</P>
        <P>👻 Un titulaire absent et non remplacé compte 2,5 dans la moyenne défensive de son équipe.</P>
        <P>✨ Un joueur qui a marqué un essai réel ne peut pas marquer d’essai virtuel en plus.</P>
        <P>📊 Il n’existe pas de source libre pour les notes individuelles : le jeu les estime d’après le vrai score, l’écart, le poste et le niveau du joueur, de la même façon pour tout le monde.</P>
        <P style={{ marginBottom: 0 }}>💸 Libérer un joueur rembourse 50 % de son prix d’achat.</P>
      </Card>
    </Screen>
  );
}
