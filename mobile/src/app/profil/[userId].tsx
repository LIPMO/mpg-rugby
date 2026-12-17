// 👤 Profil public d'un joueur du serveur : stats, ligues, ajout en pote, message, blocage, modération.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Badge, Button, Card, ErrorText, FadeIn, Loading, RoleBadge, Row, Screen, SectionTitle, UserAvatar, styles as ui } from '../../components/ui';
import { isSoon, SoonCard } from '../../features/community/common';
import { api } from '../../lib/api';
import { ago, isStaff, refreshCommunity } from '../../lib/community';
import { confirm, notify } from '../../lib/dialog';
import { useSession } from '../../lib/session';
import { alpha, colors, fonts, radius, spacing } from '../../lib/theme';
import type { PublicProfile } from '../../lib/types-community';

function Stat({ value, label, color = colors.text }: { value: number | string; label: string; color?: string }) {
  return (
    <View style={{ flexBasis: '30%', flexGrow: 1, alignItems: 'center', paddingVertical: spacing.md, borderRadius: radius.md, backgroundColor: 'rgba(255,240,220,0.05)' }}>
      <Text style={{ color, fontSize: 24, fontWeight: '800', fontFamily: fonts.family }}>{value}</Text>
      <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 2 }}>{label}</Text>
    </View>
  );
}

const MUTES = [
  { minutes: 15, label: '15 min' },
  { minutes: 60, label: '1 h' },
  { minutes: 24 * 60, label: '24 h' },
  { minutes: 7 * 24 * 60, label: '7 jours' },
];

export default function ProfileScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const id = Number(userId);
  const { user } = useSession();
  const [p, setP] = useState<PublicProfile | null>(null);
  const [soon, setSoon] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setP(await api<PublicProfile>(`/users/${id}`));
      setError(null);
    } catch (e) {
      if (isSoon(e)) setSoon(true);
      else setError((e as Error).message);
    }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  async function act(fn: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    try {
      await fn();
      if (ok) notify(ok);
      await load();
      void refreshCommunity();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const me = user?.id === id;
  const staff = isStaff(user, 'chat.moderate') && !me;

  if (soon) {
    return (
      <Screen>
        <SoonCard what="Les profils des joueurs" />
      </Screen>
    );
  }
  if (!p) {
    return (
      <Screen>
        <ErrorText>{error}</ErrorText>
        {error ? null : <Loading />}
      </Screen>
    );
  }

  const s = p.stats;
  const played = s.wins + s.draws + s.losses;
  const ratio = played ? Math.round((s.wins / played) * 100) : 0;

  return (
    <Screen>
      <Stack.Screen options={{ title: p.username }} />
      <FadeIn>
        <Card strong style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
          <UserAvatar name={p.username} size={92} online={p.online} />
          <Text style={[ui.h1, { marginTop: spacing.md, marginBottom: 4 }]}>{p.username}</Text>
          <Row style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
            <RoleBadge role={p.role} />
            {p.friend === 'friends' ? <Badge label="🤝 Ton pote" color={colors.success} /> : null}
            {p.blocked ? <Badge label="⛔ Bloqué" color={colors.danger} /> : null}
          </Row>
          <Text style={{ color: p.online ? colors.success : colors.faint, marginTop: spacing.sm, fontSize: 13 }}>
            {p.online ? '🟢 En ligne' : p.lastSeen ? `Vu ${ago(p.lastSeen)}` : 'Hors ligne'}
            {' · '}
            Inscrit {new Date(p.createdAt).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
          </Text>

          {!me ? (
            <View style={{ alignSelf: 'stretch', marginTop: spacing.lg, gap: spacing.sm }}>
              <Row>
                {p.friend === 'friends' ? (
                  <Button title="💬 Message" onPress={() => router.push(`/dm/${p.id}?name=${encodeURIComponent(p.username)}`)} style={{ flex: 1, marginBottom: 0 }} />
                ) : p.friend === 'none' ? (
                  <Button
                    title="＋ Ajouter en pote"
                    loading={busy}
                    onPress={() => void act(() => api('/friends/requests', { method: 'POST', body: { username: p.username } }), 'Demande envoyée 🍻')}
                    style={{ flex: 1, marginBottom: 0 }}
                  />
                ) : p.friend === 'incoming' ? (
                  <Button title="📬 Répondre à sa demande" onPress={() => router.navigate('/potes?onglet=demandes')} style={{ flex: 1, marginBottom: 0 }} />
                ) : (
                  <Button title="Demande envoyée" variant="secondary" disabled style={{ flex: 1, marginBottom: 0 }} />
                )}
                {p.friend !== 'friends' ? (
                  <Button title="💬" variant="secondary" accessibilityLabel="Message privé" onPress={() => router.push(`/dm/${p.id}?name=${encodeURIComponent(p.username)}`)} style={{ marginBottom: 0 }} />
                ) : null}
              </Row>
            </View>
          ) : null}
        </Card>
      </FadeIn>

      <ErrorText>{error}</ErrorText>

      <FadeIn delay={60}>
        <SectionTitle>🏉 Sur le terrain</SectionTitle>
        <Card>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            <Stat value={s.points} label="Points" color={colors.amberSoft} />
            <Stat value={s.titles} label={s.titles > 1 ? 'Titres' : 'Titre'} color={colors.gold} />
            <Stat value={`${ratio} %`} label="Victoires" />
            <Stat value={s.wins} label="Gagnés" color={colors.success} />
            <Stat value={s.draws} label="Nuls" />
            <Stat value={s.losses} label="Perdus" color={colors.rose} />
          </View>
          <Text style={[ui.p, { color: colors.muted, marginTop: spacing.md, marginBottom: 0, textAlign: 'center' }]}>
            {s.leagues} ligue{s.leagues > 1 ? 's' : ''} · {s.messages} message{s.messages > 1 ? 's' : ''} au Bar
          </Text>
        </Card>
      </FadeIn>

      {p.leagues.length ? (
        <FadeIn delay={120}>
          <SectionTitle>🏆 Ses ligues</SectionTitle>
          <Card style={{ padding: spacing.md }}>
            <Row style={{ flexWrap: 'wrap' }}>
              {p.leagues.map((l) => (
                <View key={l.id} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: alpha(colors.accent, 0.14), borderWidth: 1, borderColor: alpha(colors.accent, 0.4) }}>
                  <Text style={{ color: colors.amberSoft, fontWeight: '700' }}>{l.name}</Text>
                </View>
              ))}
            </Row>
          </Card>
        </FadeIn>
      ) : null}

      {!me ? (
        <FadeIn delay={180}>
          <SectionTitle>⚙️ Plus</SectionTitle>
          <Card>
            {p.friend === 'friends' ? (
              <Button
                title="Retirer de mes potes"
                variant="secondary"
                onPress={async () => {
                  if (await confirm('Retirer ce pote ?', `${p.username} ne sera plus dans ta liste.`, 'Retirer', true)) void act(() => api(`/friends/${p.id}`, { method: 'DELETE' }));
                }}
              />
            ) : null}
            {p.blocked ? (
              <Button title="Débloquer" variant="secondary" onPress={() => void act(() => api(`/users/${p.id}/block`, { method: 'DELETE' }), 'Débloqué')} />
            ) : (
              <Button
                title="⛔ Bloquer"
                variant="danger"
                onPress={async () => {
                  if (await confirm(`Bloquer ${p.username} ?`, 'Il ne pourra plus t’écrire en privé ni t’envoyer de demande.', 'Bloquer', true)) {
                    void act(() => api(`/users/${p.id}/block`, { method: 'POST', body: {} }), 'Bloqué');
                  }
                }}
              />
            )}
          </Card>
        </FadeIn>
      ) : null}

      {staff ? (
        <FadeIn delay={220}>
          <SectionTitle>🛡️ Modération</SectionTitle>
          <Card>
            <Text style={[ui.p, { color: colors.muted }]}>Mettre au coin (plus le droit d’écrire au Bar ni en privé) :</Text>
            <Row style={{ flexWrap: 'wrap', marginBottom: spacing.sm }}>
              {MUTES.map((m) => (
                <Button
                  key={m.minutes}
                  title={m.label}
                  small
                  variant="secondary"
                  disabled={busy}
                  onPress={() => void act(() => api(`/mod/users/${p.id}/mute`, { method: 'POST', body: { minutes: m.minutes } }), `${p.username} est au coin pour ${m.label} 🤐`)}
                />
              ))}
            </Row>
            <Button title="Lever la sanction" variant="ghost" onPress={() => void act(() => api(`/mod/users/${p.id}/mute`, { method: 'DELETE' }), 'Sanction levée')} />
            <Button title="🚩 Voir les signalements" variant="secondary" onPress={() => router.push('/moderation')} />
          </Card>
        </FadeIn>
      ) : null}
    </Screen>
  );
}
