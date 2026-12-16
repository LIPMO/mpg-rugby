// Accueil : mes ligues + créer / rejoindre une ligue
import { Link, Stack, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Badge, Button, Card, ErrorText, H2, Input, Loading, P, Row, Screen } from '../components/ui';
import { api } from '../lib/api';
import { STATUS_LABEL } from '../lib/rules';
import { useSession } from '../lib/session';
import { colors, spacing } from '../lib/theme';
import type { League } from '../lib/types';
import { useApi } from '../lib/useApi';

export default function Home() {
  const { user } = useSession();
  const { data, error, loading, reload } = useApi<League[]>('/leagues');
  const [form, setForm] = useState<'none' | 'create' | 'join'>('none');
  const [name, setName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setFormError(null);
    try {
      const league =
        form === 'create'
          ? await api<League>('/leagues', { method: 'POST', body: { name, teamName } })
          : await api<League>('/leagues/join', { method: 'POST', body: { code, teamName } });
      setForm('none');
      setName('');
      setCode('');
      setTeamName('');
      await reload();
      router.push(`/league/${league.id}`);
    } catch (e) {
      setFormError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen refreshing={loading} onRefresh={reload}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Link href="/settings" asChild>
              <Pressable hitSlop={12}>
                <Text style={{ color: colors.text, fontSize: 22 }}>⚙️</Text>
              </Pressable>
            </Link>
          ),
        }}
      />
      <P muted>Salut {user?.username} 👋</P>
      <H2>Mes ligues</H2>
      {loading && !data ? <Loading /> : null}
      <ErrorText>{error}</ErrorText>
      {data && data.length === 0 ? (
        <Card>
          <P>Tu n’es dans aucune ligue pour l’instant.</P>
          <P muted style={{ marginBottom: 0 }}>Crée la tienne et partage le code à tes potes, ou rejoins une ligue avec un code d’invitation.</P>
        </Card>
      ) : null}
      {data?.map((l) => (
        <Pressable key={l.id} onPress={() => router.push(`/league/${l.id}`)}>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', flex: 1 }}>{l.name}</Text>
              <Badge label={STATUS_LABEL[l.status].label} color={STATUS_LABEL[l.status].color} />
            </Row>
            <P muted style={{ marginTop: spacing.xs, marginBottom: 0 }}>
              {l.team_name} • {l.member_count}/{l.max_members} managers
            </P>
          </Card>
        </Pressable>
      ))}

      {form === 'none' ? (
        <Row style={{ marginTop: spacing.md }}>
          <Button title="➕ Créer une ligue" onPress={() => setForm('create')} style={{ flex: 1 }} />
          <Button title="🔑 Rejoindre" variant="secondary" onPress={() => setForm('join')} style={{ flex: 1 }} />
        </Row>
      ) : (
        <Card style={{ marginTop: spacing.md }}>
          <H2>{form === 'create' ? 'Nouvelle ligue' : 'Rejoindre une ligue'}</H2>
          {form === 'create' ? (
            <Input label="Nom de la ligue" value={name} onChangeText={setName} placeholder="La ligue du comptoir" maxLength={40} />
          ) : (
            <Input label="Code d'invitation" value={code} onChangeText={(t) => setCode(t.toUpperCase())} autoCapitalize="characters" placeholder="ABC123" maxLength={12} />
          )}
          <Input label="Nom de ton équipe" value={teamName} onChangeText={setTeamName} placeholder="Les Saucissons Volants" maxLength={40} />
          <ErrorText>{formError}</ErrorText>
          <Button title={form === 'create' ? 'Créer la ligue' : 'Rejoindre'} onPress={submit} loading={busy} />
          <Button title="Annuler" variant="ghost" onPress={() => setForm('none')} />
        </Card>
      )}
      <View style={{ height: spacing.xl }} />
    </Screen>
  );
}
