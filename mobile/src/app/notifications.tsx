// Centre de notifications : résultats, mercato, échanges… Touche une notification pour ouvrir l'écran concerné.
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, ErrorText, Loading, P, Row, Screen } from '../components/ui';
import { HelpButton, OfflineBanner } from '../features/ux';
import { api } from '../lib/api';
import { colors, fs, spacing, useDisplaySettings } from '../lib/theme';
import { plural, typo } from '../lib/typo';
import type { InboxItem, InboxPage } from '../lib/types-ux';
import { useApi } from '../lib/useApi';

const KIND_EMOJI: Record<string, string> = {
  gameweek_result: '🏉',
  mercato_result: '🔨',
  wishlist_free: '⭐',
  trade_offer: '🤝',
  trade_accepted: '✅',
  trade_refused: '❌',
  lineup_reminder: '⏰',
  prono_reminder: '🔮',
  prono_result: '🔮',
  dm: '💬',
  friend: '🤝',
  mention: '🍻',
  badge: '🏅',
  report: '🚩',
  moderation: '🛡️',
};

export default function NotificationsScreen() {
  useDisplaySettings();
  const inbox = useApi<InboxPage>('/me/notifications?limit=30');
  const [more, setMore] = useState<InboxItem[]>([]);
  const [hasMore, setHasMore] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const items = [...(inbox.data?.items ?? []), ...more];
  const unread = items.filter((i) => !i.read_at).length;
  const canLoadMore = hasMore ?? inbox.data?.hasMore ?? false;

  function refresh() {
    setMore([]);
    setHasMore(null);
    void inbox.reload();
  }

  function markLocally(ids: Set<number> | 'all') {
    const now = new Date().toISOString();
    const upd = (i: InboxItem) => (ids === 'all' || ids.has(i.id) ? { ...i, read_at: i.read_at ?? now } : i);
    inbox.setData((d) => (d ? { ...d, items: d.items.map(upd), unread: ids === 'all' ? 0 : Math.max(0, d.unread - 1) } : d));
    setMore((m) => m.map(upd));
  }

  async function open(n: InboxItem) {
    if (!n.read_at) {
      markLocally(new Set([n.id]));
      void api(`/me/notifications/${n.id}/read`, { method: 'POST' }).catch(() => undefined);
    }
    if (n.link) router.push(n.link as never);
  }

  async function readAll() {
    setBusy(true);
    setError(null);
    try {
      await api('/me/notifications/read-all', { method: 'POST' });
      markLocally('all');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function loadMore() {
    const last = items.at(-1);
    if (!last) return;
    setBusy(true);
    try {
      const page = await api<InboxPage>(`/me/notifications?limit=30&before=${last.id}`);
      setMore((m) => [...m, ...page.items]);
      setHasMore(page.hasMore);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen refreshing={inbox.loading} onRefresh={refresh}>
      <Stack.Screen options={{ headerRight: () => <HelpButton screen="notifications" /> }} />
      <OfflineBanner since={inbox.offlineSince} />
      {inbox.loading && !inbox.data ? <Loading /> : null}
      <ErrorText>{inbox.error ?? error}</ErrorText>
      {inbox.data ? (
        <Row style={{ justifyContent: 'space-between', marginBottom: spacing.md }}>
          <P muted style={{ marginBottom: 0 }}>{unread ? plural(unread, 'non lue', 'non lues') : 'Tout est lu 👌'}</P>
          <Button title="✔️ Tout marquer lu" small variant="secondary" onPress={readAll} loading={busy} disabled={!unread || !!inbox.offlineSince} />
        </Row>
      ) : null}
      {inbox.data && items.length === 0 ? (
        <Card>
          <P style={{ marginBottom: 0 }}>Rien de neuf pour l’instant. Les résultats de tes matchs et de tes enchères arriveront ici 📬</P>
        </Card>
      ) : null}
      {items.map((n) => (
        <Pressable
          key={n.id}
          accessibilityRole="button"
          accessibilityLabel={`${n.read_at ? '' : 'Non lue : '}${n.title}`}
          onPress={() => open(n)}
        >
          <Card style={{ borderColor: n.read_at ? colors.border : colors.accent, opacity: n.read_at ? 0.75 : 1, padding: spacing.md }}>
            <Row style={{ alignItems: 'flex-start' }}>
              <Text style={{ fontSize: fs(20) }}>{KIND_EMOJI[n.kind] ?? '📣'}</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: n.read_at ? '500' : '800', fontSize: fs(15) }}>{typo(n.title)}</Text>
                {n.body ? <Text style={{ color: colors.muted, fontSize: fs(13), marginTop: 2 }}>{typo(n.body)}</Text> : null}
                <Text style={{ color: colors.faint, fontSize: fs(11), marginTop: 4 }}>
                  {n.league_name ? `${n.league_name} • ` : ''}
                  {timeAgo(n.created_at)}
                  {n.link ? ' • ouvrir ›' : ''}
                </Text>
              </View>
              {!n.read_at ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent, marginTop: 6 }} /> : null}
            </Row>
          </Card>
        </Pressable>
      ))}
      {canLoadMore ? <Button title="Voir plus anciennes" variant="ghost" onPress={loadMore} loading={busy} /> : null}
      <View style={{ height: spacing.xl }} />
    </Screen>
  );
}

function timeAgo(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'à l’instant';
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 7) return `il y a ${d} j`;
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
}
