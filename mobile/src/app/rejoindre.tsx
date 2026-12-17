// Rejoindre une ligue depuis un lien d'invitation (…/jouer/rejoindre?code=XXXX) ou un QR code.
// Accessible sans être connecté : le code est gardé de côté le temps de se connecter.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Button, Card, ErrorText, H2, InfoBox, Input, P, Row, Screen } from '../components/ui';
import { getPendingInvite, HelpButton, savePendingInvite } from '../features/ux';
import { api } from '../lib/api';
import { useSession } from '../lib/session';
import { fs } from '../lib/theme';
import type { League } from '../lib/types';

export default function Rejoindre() {
  const params = useLocalSearchParams<{ code?: string }>();
  const { user, onboarded } = useSession();
  const [code, setCode] = useState(cleanCode(params.code));
  const [teamName, setTeamName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Pas de code dans le lien : on reprend celui gardé avant la connexion.
  // Une fois connecté, le code est dans le formulaire : on l'oublie pour ne pas rouvrir cet écran en boucle.
  useEffect(() => {
    void (async () => {
      if (params.code) setCode(cleanCode(params.code));
      else {
        const c = await getPendingInvite();
        if (c) setCode((cur) => cur || c);
      }
      if (user) await savePendingInvite(null);
    })();
  }, [params.code, user]);

  async function goLogin() {
    if (code) await savePendingInvite(code);
    router.replace(onboarded ? '/login' : '/welcome');
  }

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const league = await api<League>('/leagues/join', { method: 'POST', body: { code, teamName } });
      await savePendingInvite(null);
      router.replace(`/league/${league.id}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    await savePendingInvite(null);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerRight: () => <HelpButton screen="join" /> }} />
      <Card>
        <H2>🏉 On t’attend sur le terrain !</H2>
        <P muted>Un pote t’invite dans sa ligue Mon Brémus. Vérifie le code, choisis le nom de ton équipe et c’est parti.</P>
        <Input
          label="Code d'invitation"
          value={code}
          onChangeText={(t) => setCode(cleanCode(t))}
          autoCapitalize="characters"
          placeholder="ABC123"
          maxLength={12}
          style={{ fontSize: fs(22), letterSpacing: 4, fontWeight: '800' }}
        />
        {user ? (
          <>
            <Input label="Nom de ton équipe" value={teamName} onChangeText={setTeamName} placeholder="Les Saucissons Volants" maxLength={40} />
            <ErrorText>{error}</ErrorText>
            <Button title="✅ Rejoindre la ligue" onPress={join} loading={busy} disabled={code.length < 4 || teamName.trim().length < 2} />
          </>
        ) : (
          <>
            <InfoBox>Pour rejoindre la ligue, connecte-toi ou crée ton compte (30 secondes). On garde le code pour toi 😉</InfoBox>
            <Button title="🔑 Me connecter / créer mon compte" onPress={goLogin} disabled={code.length < 4} />
          </>
        )}
        <Row>
          <Button title="Annuler" variant="ghost" onPress={cancel} style={{ flex: 1 }} />
        </Row>
      </Card>
    </Screen>
  );
}

function cleanCode(raw: string | string[] | undefined): string {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return (v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}
