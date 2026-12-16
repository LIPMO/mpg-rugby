// Connexion / inscription / mot de passe oublié
import { useState } from 'react';
import { Image, Linking, Text, View } from 'react-native';
import { Button, Card, Checkbox, ErrorText, InfoBox, Input, P, Screen, Segmented } from '../components/ui';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { colors, radius, spacing } from '../lib/theme';
import type { AuthResponse } from '../lib/types';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

export default function Login() {
  const { signIn, serverUrl, restartOnboarding } = useSession();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setInfo(null);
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
        await signIn(await api<AuthResponse>('/auth/login', { method: 'POST', body: { email, password } }));
      } else if (mode === 'register') {
        if (!accepted) throw new Error('Coche la case pour accepter les CGU et la politique de confidentialité.');
        await signIn(await api<AuthResponse>('/auth/register', { method: 'POST', body: { email, username, password, acceptTerms: true } }));
      } else if (mode === 'forgot') {
        await api('/auth/forgot', { method: 'POST', body: { email } });
        setMode('reset');
        setInfo('Si un compte existe avec cet e-mail, un code à 6 chiffres vient d’être envoyé (valable 15 min). Pas d’e-mail ? Demande le code à l’organisateur du serveur.');
      } else {
        await signIn(await api<AuthResponse>('/auth/reset', { method: 'POST', body: { email, code, password } }));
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
          { value: 'forgot', label: 'Mot de passe oublié' },
        ]}
        value={mode === 'reset' ? 'forgot' : mode}
        onChange={(m) => {
          setMode(m);
          setError(null);
          setInfo(null);
        }}
      />

      <Card style={{ marginTop: spacing.md }}>
        <Input label="E-mail" value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" placeholder="toi@exemple.fr" />
        {mode === 'register' && (
          <Input label="Pseudo" value={username} onChangeText={setUsername} autoCapitalize="none" placeholder="LeTalonneurFou" maxLength={24} />
        )}
        {mode === 'reset' && <Input label="Code reçu (6 chiffres)" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} placeholder="123456" />}
        {mode !== 'forgot' && (
          <Input
            label={mode === 'reset' ? 'Nouveau mot de passe' : 'Mot de passe'}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="8 caractères minimum"
            onSubmitEditing={submit}
          />
        )}
        {mode === 'register' && (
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
        )}
        {info ? <InfoBox>{info}</InfoBox> : null}
        <ErrorText>{error}</ErrorText>
        <Button
          title={{ login: 'Se connecter', register: 'Créer mon compte', forgot: 'Recevoir un code', reset: 'Changer mon mot de passe' }[mode]}
          onPress={submit}
          loading={busy}
        />
      </Card>

      <P muted style={{ textAlign: 'center', fontSize: 13 }}>Serveur : {serverUrl || 'non configuré'}</P>
      <Button title="Changer de serveur / revoir le tutoriel" variant="ghost" onPress={restartOnboarding} />
      <P muted style={{ textAlign: 'center', fontSize: 12 }}>
        Mon Brémus est un jeu indépendant, sans lien avec la LNR, la FFR ou les clubs du Top 14.
      </P>
    </Screen>
  );
}
