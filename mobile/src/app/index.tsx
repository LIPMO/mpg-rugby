// Accueil : mes ligues + créer / rejoindre une ligue
import { Link, Stack, router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChangePasswordForm } from '../features/ChangePassword';
import { InstallBanner } from '../components/InstallBanner';
import { UpdateBanner } from '../components/UpdateBanner';
import { Badge, Button, Card, ErrorText, H2, Input, Loading, P, Row, Screen } from '../components/ui';
import { api } from '../lib/api';
import { formatDate, STATUS_LABEL } from '../lib/rules';
import { getSeenMap } from '../lib/seen';
import { syncNotifications } from '../lib/notifications';
import { useSession } from '../lib/session';
import { colors, spacing } from '../lib/theme';
import type { League, LeagueSummary } from '../lib/types';
import { useApi } from '../lib/useApi';

export default function Home() {
  const { user } = useSession();
  const { data, error, loading, reload } = useApi<LeagueSummary[]>('/leagues');
  const [seen, setSeen] = useState<Record<number, number>>({});
  const ids = (data ?? []).map((l) => l.id).join(',');
  // Recharge en revenant sur l'accueil (compo validée, messages lus…).
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) firstFocus.current = false;
      else void reload();
      // Remet à jour les rappels de compo (ex. compo validée → plus de rappel).
      void syncNotifications().catch(() => undefined);
    }, [reload]),
  );
  useFocusEffect(
    useCallback(() => {
      if (ids) void getSeenMap(ids.split(',').map(Number)).then(setSeen);
    }, [ids]),
  );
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
      {user?.mustChangePassword ? (
        <Card>
          <H2>🔑 Choisis ton mot de passe</H2>
          <ChangePasswordForm provisional />
        </Card>
      ) : null}
      <UpdateBanner />
      <InstallBanner />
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
              {l.rank ? ` • ${['🥇 ', '🥈 ', '🥉 '][l.rank - 1] ?? ''}${l.rank === 1 ? '1er' : `${l.rank}e`}` : ''}
            </P>
            <LeagueAlerts l={l} unread={l.last_message_id > (seen[l.id] ?? 0)} />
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

/** Ce qui attend le manager dans cette ligue : compo à valider, enchères, messages. */
function LeagueAlerts({ l, unread }: { l: LeagueSummary; unread: boolean }) {
  const lines: { text: string; color: string }[] = [];
  if (l.status === 'mercato') {
    lines.push(
      l.pending_bids > 0
        ? { text: `🤫 ${l.pending_bids} enchère(s) secrète(s) en cours (tour ${l.mercato_round})`, color: colors.gold }
        : { text: `💰 Mercato ouvert (tour ${l.mercato_round}) : place tes enchères !`, color: colors.warning },
    );
  }
  if (l.status === 'season' && l.next_match) {
    const nm = l.next_match;
    lines.push(
      nm.lineup_saved
        ? { text: `✅ Compo prête pour la J${nm.gameweek} contre ${nm.opponent}`, color: colors.success }
        : { text: `⚠️ Compo à valider avant ${formatDate(nm.first_kickoff)} contre ${nm.opponent}`, color: colors.warning },
    );
  }
  if (unread) lines.push({ text: '🍺 Nouveaux messages au Comptoir', color: colors.accent });
  if (lines.length === 0) return null;
  return (
    <View style={{ marginTop: spacing.sm, gap: 2 }}>
      {lines.map((x) => (
        <Text key={x.text} style={{ color: x.color, fontSize: 13, fontWeight: '600' }}>
          {x.text}
        </Text>
      ))}
    </View>
  );
}
