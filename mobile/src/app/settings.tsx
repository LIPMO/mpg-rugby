// Réglages : compte, serveur, tutoriel, pages légales, déconnexion, suppression du compte.
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { useState } from 'react';
import { Linking } from 'react-native';
import { Button, Card, ErrorText, H2, InfoBox, Input, P, Screen } from '../components/ui';
import { ChangePasswordForm } from '../features/ChangePassword';
import { NotificationSettings } from '../features/NotificationSettings';
import { api, testServer } from '../lib/api';
import { confirm, notify } from '../lib/dialog';
import { useSession } from '../lib/session';
import { spacing } from '../lib/theme';

export default function Settings() {
  const { user, serverUrl, signOut, changeServer } = useSession();
  const [url, setUrl] = useState(serverUrl);
  const [testing, setTesting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [showDelete, setShowDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function saveServer() {
    setTesting(true);
    const ok = await testServer(url);
    setTesting(false);
    if (!ok) return notify('Serveur injoignable', 'Vérifie l’adresse (avec https://) et que le serveur est allumé.');
    if (await confirm('Changer de serveur ?', 'Tu seras déconnecté et devras te reconnecter (ou créer un compte) sur le nouveau serveur.')) {
      await changeServer(url);
      await signOut();
    }
  }

  async function deleteAccount() {
    const ok = await confirm(
      'Supprimer définitivement ton compte ?',
      'Ton profil, ton nom d’utilisateur et tes accès sont effacés. Tes équipes restent dans les ligues sous le nom « Équipe supprimée » pour ne pas fausser le classement des autres. Action irréversible.',
      'Supprimer',
      true,
    );
    if (!ok) return;
    setDeleting(true);
    setError(null);
    try {
      await api('/me/delete', { method: 'POST', body: { password } });
      notify('Compte supprimé', 'Toutes tes données personnelles ont été effacées. Merci d’avoir joué !');
      await signOut();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Screen>
      <Card>
        <H2>Mon compte</H2>
        <P>👤 {user?.username}</P>
        <Button title="Se déconnecter" variant="secondary" onPress={signOut} />
      </Card>

      <Card>
        <H2>🔑 Mot de passe</H2>
        <ChangePasswordForm provisional={user?.mustChangePassword} />
        <P muted style={{ fontSize: 12 }}>Mot de passe oublié ? Pas d’e-mail ici : demande un mot de passe provisoire à l’admin du serveur.</P>
      </Card>

      <NotificationSettings />

      <Card>
        <H2>Aide</H2>
        <Button title="📖 Tutoriel & règles du jeu" variant="secondary" onPress={() => router.push('/rules')} />
      </Card>

      <Card>
        <H2>Serveur</H2>
        <Input value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
        <Button title="Tester et utiliser ce serveur" variant="secondary" onPress={saveServer} loading={testing} disabled={url === serverUrl} />
      </Card>

      <Card>
        <H2>Informations légales</H2>
        <Button title="Conditions d’utilisation" variant="ghost" onPress={() => Linking.openURL(`${serverUrl}/legal/terms.html`)} />
        <Button title="Politique de confidentialité" variant="ghost" onPress={() => Linking.openURL(`${serverUrl}/legal/privacy.html`)} />
        <P muted style={{ fontSize: 12 }}>
          Mon Brémus est un jeu indépendant, sans aucun lien avec la Ligue Nationale de Rugby (LNR), la Fédération Française de Rugby (FFR) ou les clubs du
          Top 14. Version {Constants.expoConfig?.version ?? '—'}.
        </P>
      </Card>

      <Card>
        <H2>Zone dangereuse</H2>
        {!showDelete ? (
          <Button title="Supprimer mon compte" variant="danger" onPress={() => setShowDelete(true)} />
        ) : (
          <>
            <InfoBox tone="warning">Pour confirmer, saisis ton mot de passe.</InfoBox>
            <Input value={password} onChangeText={setPassword} secureTextEntry placeholder="Mot de passe" />
            <ErrorText>{error}</ErrorText>
            <Button title="Supprimer définitivement" variant="danger" onPress={deleteAccount} loading={deleting} disabled={!password} />
            <Button title="Annuler" variant="ghost" onPress={() => setShowDelete(false)} />
          </>
        )}
      </Card>
      <P muted style={{ height: spacing.xl }}> </P>
    </Screen>
  );
}
