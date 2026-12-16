// Connexion / inscription. Pas d'e-mail : juste un nom d'utilisateur et un mot de passe.
// Mot de passe oublié → l'admin du serveur donne un mot de passe provisoire.
import { useState } from 'react';
import { Image, Linking, Text, View } from 'react-native';
import { Button, Card, Checkbox, ErrorText, InfoBox, Input, P, Screen, Segmented } from '../components/ui';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { colors, radius, spacing } from '../lib/theme';
import type { AuthResponse } from '../lib/types';

type Mode = 'login' | 'register' | 'forgot';

export default function Login() {
  const { signIn, serverUrl, restartOnboarding } = useSession();
  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const submit = () =>
    run(async () => {
      if (mode === 'login') {
        await signIn(await api<AuthResponse>('/auth/login', { method: 'POST', body: { username, password } }));
      } else if (mode === 'register') {
        if (!accepted) throw new Error('Coche la case pour accepter les CGU et la politique de confidentialité.');
        await signIn(await api<AuthResponse>('/auth/register', { method: 'POST', body: { username, password, acceptTerms: true } }));
      }
    });

  const legal = (page: string) => Linking.openURL(`${serverUrl}/legal/${page}`);

  return (
    <Screen edges={['top', 'bottom']}>
      <View style={{ alignItems: 'center', marginBottom: spacing.lg }}>
        <Image source={require('../../assets/logo.png')} style={{ width: 220, height: 198, borderRadius: radius.lg }} resizeMode="contain" />
      </View>

      <Segmented<Mode>
        options={[
          { value: 'login', label: 'Connexion' },
          { value: 'register', label: 'Créer un compte' },
          { value: 'forgot', label: '🔑 Oublié ?' },
        ]}
        value={mode}
        onChange={(m) => {
          setMode(m);
          setError(null);
        }}
      />

      {mode === 'forgot' ? (
        <Card style={{ marginTop: spacing.md }}>
          <P>🔑 Pas de panique, il n’y a pas d’e-mail dans Mon Brémus : c’est l’admin du serveur (celui qui a installé le jeu) qui s’en occupe.</P>
          <InfoBox>
            1. Envoie-lui ton nom d’utilisateur (SMS, WhatsApp…).{'\n'}
            2. Il te génère un mot de passe provisoire depuis sa page admin.{'\n'}
            3. Connecte-toi avec : l’appli te demandera aussitôt d’en choisir un nouveau.
          </InfoBox>
          <Button title="J’ai mon mot de passe provisoire" variant="secondary" onPress={() => setMode('login')} />
        </Card>
      ) : (
        <Card style={{ marginTop: spacing.md }}>
          <Input
            label="Nom d’utilisateur"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={mode === 'register' ? 'username-new' : 'username'}
            placeholder="LeTalonneurFou"
            maxLength={24}
          />
          <Input
            label="Mot de passe"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
            placeholder="8 caractères minimum"
            onSubmitEditing={submit}
          />
          {mode === 'register' && (
            <>
              <P muted style={{ fontSize: 12 }}>
                3 à 24 caractères : lettres, chiffres, « _ », « . » ou « - », sans espace. C’est ce nom que tes potes verront. Aucune adresse e-mail
                n’est demandée.
              </P>
              <Checkbox checked={accepted} onChange={setAccepted}>
                <Text style={{ color: colors.text, lineHeight: 21 }}>
                  J’ai lu et j’accepte les{' '}
                  <Text style={{ color: colors.accent, textDecorationLine: 'underline' }} onPress={() => legal('terms.html')}>
                    conditions d’utilisation
                  </Text>{' '}
                  et la{' '}
                  <Text style={{ color: colors.accent, textDecorationLine: 'underline' }} onPress={() => legal('privacy.html')}>
                    politique de confidentialité
                  </Text>
                  .
                </Text>
              </Checkbox>
            </>
          )}
          <ErrorText>{error}</ErrorText>
          <Button title={mode === 'login' ? 'Se connecter' : 'Créer mon compte'} onPress={submit} loading={busy} />
        </Card>
      )}

      <P muted style={{ textAlign: 'center', fontSize: 13 }}>Serveur : {serverUrl || 'non configuré'}</P>
      <Button title="Changer de serveur / revoir le tutoriel" variant="ghost" onPress={restartOnboarding} />
      <P muted style={{ textAlign: 'center', fontSize: 12 }}>
        Mon Brémus est un jeu indépendant, sans lien avec la LNR, la FFR ou les clubs du Top 14.
      </P>
    </Screen>
  );
}
