// Adresse inconnue : vieux lien, faute de frappe.
import { router, Stack } from 'expo-router';
import { Button, Card, H2, P, Screen } from '../components/ui';

export default function Introuvable() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Page introuvable' }} />
      <Card>
        <H2>🏉 En touche !</H2>
        <P muted>Cette page n’existe pas ou plus. Le lien est peut-être trop vieux.</P>
        <Button title="🏠 Retour à l’accueil" onPress={() => router.replace('/')} />
      </Card>
    </Screen>
  );
}
