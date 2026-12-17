// 🤝 Les potes : amis en ligne, demandes, ajout par pseudo et annuaire de tout le serveur.
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, Empty, ErrorText, FadeIn, IconButton, Input, Loading, RoleBadge, Row, Screen, SectionTitle, Segmented, UserAvatar, styles as ui } from '../components/ui';
import { isSoon, SoonCard } from '../features/community/common';
import { api } from '../lib/api';
import { ago, refreshCommunity, useCommunity } from '../lib/community';
import { notify } from '../lib/dialog';
import { colors, fonts, spacing } from '../lib/theme';
import type { DirectoryUser, FriendsData, Role } from '../lib/types-community';

type Tab = 'potes' | 'demandes' | 'annuaire';

function PersonRow({
  id,
  username,
  role,
  online,
  sub,
  right,
}: {
  id: number;
  username: string;
  role?: Role;
  online?: boolean;
  sub?: string;
  right?: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Profil de ${username}`}
      onPress={() => router.push(`/profil/${id}`)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        paddingVertical: 10,
        paddingHorizontal: spacing.sm,
        borderRadius: 16,
        backgroundColor: pressed ? 'rgba(255,240,220,0.08)' : 'transparent',
      })}
    >
      <UserAvatar name={username} size={44} online={online} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Row style={{ gap: 6 }}>
          <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: 16, flexShrink: 1, fontFamily: fonts.family }}>
            {username}
          </Text>
          <RoleBadge role={role} />
        </Row>
        {sub ? <Text style={{ color: online ? colors.success : colors.faint, fontSize: 13, marginTop: 1 }}>{sub}</Text> : null}
      </View>
      {right ? <Row style={{ gap: 6 }}>{right}</Row> : null}
    </Pressable>
  );
}

export default function PotesScreen() {
  const params = useLocalSearchParams<{ onglet?: string }>();
  const counts = useCommunity();
  const [tab, setTab] = useState<Tab>(params.onglet === 'demandes' || params.onglet === 'annuaire' ? params.onglet : 'potes');
  const [data, setData] = useState<FriendsData | null>(null);
  const [soon, setSoon] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [add, setAdd] = useState('');
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [dir, setDir] = useState<DirectoryUser[] | null>(null);
  const [dirLoading, setDirLoading] = useState(false);
  const [dirKey, setDirKey] = useState(0);

  const load = useCallback(async () => {
    try {
      setData(await api<FriendsData>('/friends'));
      setError(null);
      setSoon(false);
    } catch (e) {
      if (isSoon(e)) setSoon(true);
      else setError((e as Error).message);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      const t = setInterval(() => void load(), 20_000);
      return () => clearInterval(t);
    }, [load]),
  );

  // Annuaire : recherche avec un petit délai pendant la frappe.
  useEffect(() => {
    if (tab !== 'annuaire') return;
    const t = setTimeout(() => {
      setDirLoading(true);
      api<{ users: DirectoryUser[] }>(`/users?q=${encodeURIComponent(q.trim())}`)
        .then((r) => {
          setDir(r.users ?? []);
          setError(null);
        })
        .catch((e) => {
          if (isSoon(e)) setSoon(true);
          else setError((e as Error).message);
        })
        .finally(() => setDirLoading(false));
    }, 300);
    return () => clearTimeout(t);
  }, [q, tab, dirKey]);

  async function act(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    try {
      await fn();
      if (ok) notify(ok);
      await load();
      void refreshCommunity();
      setDirKey((k) => k + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function sendRequest(username: string) {
    const u = username.trim().replace(/^@/, '');
    if (!u) return;
    await act(() => api('/friends/requests', { method: 'POST', body: { username: u } }), `Demande envoyée à ${u} 🍻`);
    setAdd('');
  }

  const friends = data?.friends ?? [];
  const onlineFriends = friends.filter((f) => f.online);
  const offlineFriends = friends.filter((f) => !f.online);
  const incoming = data?.incoming ?? [];
  const outgoing = data?.outgoing ?? [];
  const pending = Math.max(incoming.length, counts.friendRequests);

  const dmButton = (id: number, username: string) => (
    <IconButton label={`Écrire à ${username}`} onPress={() => router.push(`/dm/${id}?name=${encodeURIComponent(username)}`)}>
      💬
    </IconButton>
  );

  return (
    <Screen
      title="Les potes"
      subtitle={data ? `${onlineFriends.length} en ligne · ${friends.length} pote${friends.length > 1 ? 's' : ''}` : 'La bande'}
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
    >
      {soon ? (
        <SoonCard what="Les potes et l’annuaire" />
      ) : (
        <>
          <View style={{ marginBottom: spacing.md }}>
            <Segmented<Tab>
              value={tab}
              onChange={setTab}
              options={[
                { value: 'potes', label: '🤝 Mes potes' },
                { value: 'demandes', label: pending ? `📬 Demandes (${pending})` : '📬 Demandes' },
                { value: 'annuaire', label: '🔎 Annuaire' },
              ]}
            />
          </View>
          <ErrorText>{error}</ErrorText>

          {tab === 'potes' ? (
            data === null ? (
              <Loading />
            ) : friends.length === 0 ? (
              <Card>
                <Empty emoji="🍻" title="Pas encore de potes ici" text="Ajoute tes potes par leur pseudo, ou fouille l’annuaire de tout le serveur.">
                  <Button title="🔎 Ouvrir l’annuaire" onPress={() => setTab('annuaire')} style={{ marginTop: spacing.md, alignSelf: 'stretch' }} />
                </Empty>
              </Card>
            ) : (
              <>
                {onlineFriends.length ? (
                  <>
                    <SectionTitle>🟢 Au comptoir</SectionTitle>
                    <Card style={{ padding: 6 }}>
                      {onlineFriends.map((f, i) => (
                        <FadeIn key={f.id} delay={Math.min(i, 8) * 30}>
                          <PersonRow id={f.id} username={f.username} role={f.role} online sub="En ligne" right={dmButton(f.id, f.username)} />
                        </FadeIn>
                      ))}
                    </Card>
                  </>
                ) : null}
                {offlineFriends.length ? (
                  <>
                    <SectionTitle>🌙 Pas là</SectionTitle>
                    <Card style={{ padding: 6 }}>
                      {offlineFriends.map((f) => (
                        <PersonRow
                          key={f.id}
                          id={f.id}
                          username={f.username}
                          role={f.role}
                          online={false}
                          sub={f.lastSeen ? `Vu ${ago(f.lastSeen)}` : 'Hors ligne'}
                          right={dmButton(f.id, f.username)}
                        />
                      ))}
                    </Card>
                  </>
                ) : null}
              </>
            )
          ) : null}

          {tab === 'demandes' ? (
            <>
              <Card>
                <Text style={ui.h2}>➕ Ajouter un pote</Text>
                <Input
                  placeholder="Son pseudo"
                  value={add}
                  onChangeText={setAdd}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="send"
                  onSubmitEditing={() => void sendRequest(add)}
                />
                <Button title="Envoyer la demande" onPress={() => void sendRequest(add)} loading={busy} disabled={!add.trim()} />
              </Card>
              <SectionTitle>📬 Reçues</SectionTitle>
              {incoming.length === 0 ? (
                <Card>
                  <Text style={[ui.p, { color: colors.muted, marginBottom: 0 }]}>Aucune demande en attente.</Text>
                </Card>
              ) : (
                <Card style={{ padding: 6 }}>
                  {incoming.map((r) => (
                    <PersonRow
                      key={r.id}
                      id={r.from.id}
                      username={r.from.username}
                      sub={`Demande ${ago(r.createdAt)}`}
                      right={
                        <>
                          <Button title="Accepter" small onPress={() => void act(() => api(`/friends/requests/${r.id}/accept`, { method: 'POST', body: {} }), `${r.from.username} est ton pote 🍻`)} />
                          <Button title="✕" small variant="secondary" accessibilityLabel="Refuser" onPress={() => void act(() => api(`/friends/requests/${r.id}/decline`, { method: 'POST', body: {} }))} />
                        </>
                      }
                    />
                  ))}
                </Card>
              )}
              {outgoing.length ? (
                <>
                  <SectionTitle>📤 Envoyées</SectionTitle>
                  <Card style={{ padding: 6 }}>
                    {outgoing.map((r) => (
                      <PersonRow
                        key={r.id}
                        id={r.to.id}
                        username={r.to.username}
                        sub={`Envoyée ${ago(r.createdAt)}`}
                        right={<Button title="Annuler" small variant="ghost" onPress={() => void act(() => api(`/friends/requests/${r.id}`, { method: 'DELETE' }))} />}
                      />
                    ))}
                  </Card>
                </>
              ) : null}
            </>
          ) : null}

          {tab === 'annuaire' ? (
            <>
              <Input placeholder="🔎 Chercher un joueur du serveur…" value={q} onChangeText={setQ} autoCapitalize="none" autoCorrect={false} />
              {dir === null || (dirLoading && !dir.length) ? (
                <Loading />
              ) : dir.length === 0 ? (
                <Card>
                  <Empty emoji="🤷" title="Personne à ce nom" text="Vérifie l’orthographe du pseudo." />
                </Card>
              ) : (
                <Card style={{ padding: 6 }}>
                  {dir.map((u) => (
                    <PersonRow
                      key={u.id}
                      id={u.id}
                      username={u.username}
                      role={u.role}
                      online={u.online}
                      sub={u.online ? 'En ligne' : undefined}
                      right={
                        u.friend === 'friends' ? (
                          dmButton(u.id, u.username)
                        ) : u.friend === 'outgoing' ? (
                          <Text style={{ color: colors.faint, fontSize: 13 }}>Demande envoyée</Text>
                        ) : u.friend === 'incoming' ? (
                          <Button title="Répondre" small variant="secondary" onPress={() => setTab('demandes')} />
                        ) : (
                          <Button title="＋ Ajouter" small onPress={() => void sendRequest(u.username)} disabled={busy} />
                        )
                      }
                    />
                  ))}
                </Card>
              )}
            </>
          ) : null}
        </>
      )}
    </Screen>
  );
}
