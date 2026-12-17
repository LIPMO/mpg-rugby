// 🍻 Le Bar : la discussion de tout le serveur (tous les comptes), en direct.
import { router, useFocusEffect } from 'expo-router';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTabBarReserve } from '../components/TabBar';
import { Backdrop, ErrorText, haptic, IconButton, LargeTitle, RoleBadge, UserAvatar, styles as ui } from '../components/ui';
import { ActionSheet, Composer, DayPill, isSoon, MutedNotice, type SheetAction, SoonCard } from '../features/community/common';
import { api } from '../lib/api';
import { clearCounter, clock, dayLabel, isMuted, isStaff } from '../lib/community';
import { confirm, notify } from '../lib/dialog';
import { useSession } from '../lib/session';
import { alpha, colors, fonts, glass, radius, spacing } from '../lib/theme';
import { type BarMessage, type BarPage, REACTIONS } from '../lib/types-community';

const POLL_MS = 3000;
const PAGE = 50;

/** Texte d'un message, avec les @mentions mises en avant. */
function Body({ text, me, mine }: { text: string; me: string; mine: boolean }) {
  const parts = text.split(/(@[\p{L}\p{N}_.-]{2,30})/u);
  return (
    <Text style={{ color: mine ? colors.onAccent : colors.text, fontSize: 15.5, lineHeight: 21, fontFamily: fonts.family }}>
      {parts.map((p, i) => {
        if (i % 2 === 0) return p;
        const isMe = p.slice(1).toLowerCase() === me.toLowerCase();
        return (
          <Text
            key={i}
            style={{ fontWeight: '800', color: mine ? colors.onAccent : isMe ? colors.amberSoft : colors.accent, backgroundColor: isMe && !mine ? 'rgba(245,165,36,0.22)' : undefined }}
          >
            {p}
          </Text>
        );
      })}
    </Text>
  );
}

function Bubble({
  m,
  mine,
  grouped,
  me,
  onLongPress,
  onReact,
  onOpenProfile,
}: {
  m: BarMessage;
  mine: boolean;
  grouped: boolean;
  me: string;
  onLongPress: () => void;
  onReact: (emoji: string) => void;
  onOpenProfile: () => void;
}) {
  const name = m.user?.username ?? 'Compte supprimé';
  return (
    <View style={{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start', marginTop: grouped ? 3 : spacing.md, gap: 8 }}>
      {!mine ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Profil de ${name}`} onPress={onOpenProfile} style={{ width: 34, alignSelf: 'flex-end' }}>
          {!grouped ? <UserAvatar name={name} size={34} photoUrl={m.user?.photoUrl} /> : null}
        </Pressable>
      ) : null}
      <View style={{ maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
        {!mine && !grouped ? (
          <Pressable onPress={onOpenProfile} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 3, marginLeft: 4 }}>
            <Text style={{ color: colors.amberSoft, fontWeight: '700', fontSize: 13, fontFamily: fonts.family }}>{name}</Text>
            <RoleBadge role={m.user?.role} />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Appui long pour répondre, réagir ou signaler"
          onLongPress={() => {
            haptic();
            onLongPress();
          }}
          delayLongPress={300}
          style={({ pressed }) => [
            {
              borderRadius: 20,
              borderBottomRightRadius: mine ? 6 : 20,
              borderBottomLeftRadius: mine ? 20 : 6,
              paddingHorizontal: 14,
              paddingVertical: 9,
              opacity: pressed ? 0.85 : 1,
            },
            mine ? { backgroundColor: colors.accent } : glass(true),
            m.deleted && { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border, borderStyle: 'dashed' },
          ]}
        >
          {m.replyTo && !m.deleted ? (
            <View
              style={{
                borderLeftWidth: 3,
                borderLeftColor: mine ? 'rgba(42,22,7,0.5)' : colors.accent,
                backgroundColor: mine ? 'rgba(42,22,7,0.12)' : 'rgba(0,0,0,0.18)',
                borderRadius: 8,
                paddingHorizontal: 8,
                paddingVertical: 4,
                marginBottom: 6,
              }}
            >
              <Text style={{ color: mine ? colors.onAccent : colors.amberSoft, fontWeight: '700', fontSize: 12 }}>{m.replyTo.username}</Text>
              <Text numberOfLines={2} style={{ color: mine ? 'rgba(42,22,7,0.8)' : colors.muted, fontSize: 13 }}>
                {m.replyTo.text}
              </Text>
            </View>
          ) : null}
          {m.deleted ? <Text style={{ color: colors.faint, fontStyle: 'italic' }}>🗑️ Message supprimé</Text> : <Body text={m.text} me={me} mine={mine} />}
          <Text style={{ color: mine && !m.deleted ? 'rgba(42,22,7,0.65)' : colors.faint, fontSize: 11, marginTop: 3, alignSelf: 'flex-end' }}>
            {m.editedAt && !m.deleted ? 'modifié · ' : ''}
            {clock(m.createdAt)}
          </Text>
        </Pressable>
        {m.reactions.length && !m.deleted ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 4, justifyContent: mine ? 'flex-end' : 'flex-start' }}>
            {m.reactions.map((r) => (
              <Pressable
                key={r.emoji}
                accessibilityRole="button"
                accessibilityLabel={`${r.emoji} ${r.count}${r.mine ? ', ta réaction' : ''}`}
                onPress={() => {
                  haptic();
                  onReact(r.emoji);
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 3,
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: 999,
                  borderWidth: 1,
                  borderColor: r.mine ? alpha(colors.accent, 0.7) : colors.border,
                  backgroundColor: r.mine ? alpha(colors.accent, 0.2) : 'rgba(255,240,220,0.06)',
                  transform: [{ scale: pressed ? 0.92 : 1 }],
                })}
              >
                <Text style={{ fontSize: 13 }}>{r.emoji}</Text>
                <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>{r.count}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

function toggleReaction(m: BarMessage, emoji: string): BarMessage {
  const list = m.reactions.map((r) => ({ ...r }));
  const r = list.find((x) => x.emoji === emoji);
  if (r) {
    r.count += r.mine ? -1 : 1;
    r.mine = !r.mine;
  } else list.push({ emoji, count: 1, mine: true });
  return { ...m, reactions: list.filter((x) => x.count > 0) };
}

export default function BarScreen() {
  const { user } = useSession();
  const reserve = useTabBarReserve();
  const [messages, setMessages] = useState<BarMessage[] | null>(null);
  const [online, setOnline] = useState(0);
  const [closed, setClosed] = useState<string | null>(null);
  const [slow, setSlow] = useState(0);
  const [soon, setSoon] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<BarMessage | null>(null);
  const [editing, setEditing] = useState<BarMessage | null>(null);
  const [menu, setMenu] = useState<BarMessage | null>(null);
  const [olderLoading, setOlderLoading] = useState(false);
  const [noMoreOlder, setNoMoreOlder] = useState(false);
  const [focused, setFocused] = useState(true);

  const scroll = useRef<ScrollViewInstance>(null);
  const atBottom = useRef(true);
  const contentH = useRef(0);
  const scrollY = useRef(0);
  const prependFrom = useRef<number | null>(null);
  const lastRead = useRef(0);
  const [firstPageSize, setFirstPageSize] = useState(0);

  const merge = useCallback((incoming: BarMessage[]) => {
    setMessages((prev) => {
      const map = new Map((prev ?? []).map((m) => [m.id, m]));
      for (const m of incoming) map.set(m.id, m);
      return [...map.values()].sort((a, b) => a.id - b.id);
    });
  }, []);

  const poll = useCallback(async () => {
    try {
      const page = await api<BarPage>(`/chat/general/messages?limit=${PAGE}`);
      setFirstPageSize((n) => n || page.messages.length || -1);
      merge(page.messages ?? []);
      setOnline(page.online ?? 0);
      setClosed(page.closed ? page.closedMessage || 'Le Bar est fermé pour le moment.' : null);
      setSlow(page.slowModeSeconds ?? 0);
      setError(null);
      setSoon(false);
    } catch (e) {
      if (isSoon(e)) setSoon(true);
      else setError((e as Error).message);
    }
  }, [merge]);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      clearCounter('chatUnread');
      void poll();
      const t = setInterval(() => {
        if (Platform.OS === 'web' && typeof document !== 'undefined' && document.hidden) return;
        void poll();
      }, POLL_MS);
      return () => {
        setFocused(false);
        clearInterval(t);
      };
    }, [poll]),
  );

  // Marque comme lu quand de nouveaux messages arrivent pendant qu'on regarde.
  const newest = messages?.length ? messages[messages.length - 1]!.id : 0;
  useEffect(() => {
    if (!focused || !newest || newest <= lastRead.current) return;
    lastRead.current = newest;
    clearCounter('chatUnread');
    api('/chat/general/read', { method: 'POST', body: {} }).catch(() => undefined);
  }, [newest, focused]);

  const canLoadOlder = !noMoreOlder && firstPageSize >= PAGE;

  async function loadOlder() {
    if (olderLoading || !canLoadOlder || !messages?.length) return;
    setOlderLoading(true);
    try {
      const page = await api<BarPage>(`/chat/general/messages?before=${messages[0]!.id}&limit=${PAGE}`);
      if (page.messages.length < PAGE) setNoMoreOlder(true);
      if (page.messages.length) {
        prependFrom.current = contentH.current;
        merge(page.messages);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setOlderLoading(false);
    }
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    scrollY.current = contentOffset.y;
    atBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 80;
    if (contentOffset.y < 40 && contentSize.height > layoutMeasurement.height) void loadOlder();
  }

  function onContentSize(_w: number, h: number) {
    if (prependFrom.current !== null) {
      const delta = h - prependFrom.current;
      prependFrom.current = null;
      scroll.current?.scrollTo({ y: scrollY.current + delta, animated: false });
    } else if (atBottom.current) {
      scroll.current?.scrollToEnd({ animated: contentH.current > 0 });
    }
    contentH.current = h;
  }

  async function send() {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    setError(null);
    try {
      if (editing) {
        const m = await api<BarMessage | { ok: boolean }>(`/chat/messages/${editing.id}`, { method: 'PATCH', body: { text: body } });
        if (m && 'id' in m) merge([m]);
        else merge([{ ...editing, text: body, editedAt: new Date().toISOString() }]);
        setEditing(null);
      } else {
        const m = await api<BarMessage | { ok: boolean }>('/chat/general/messages', { method: 'POST', body: replyTo ? { text: body, replyTo: replyTo.id } : { text: body } });
        atBottom.current = true;
        if (m && 'id' in m) merge([m]);
        setReplyTo(null);
      }
      setText('');
      void poll();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function react(m: BarMessage, emoji: string) {
    merge([toggleReaction(m, emoji)]); // tout de suite, corrigé au prochain relevé
    try {
      await api(`/chat/messages/${m.id}/reactions`, { method: 'POST', body: { emoji } });
    } catch (e) {
      setError((e as Error).message);
    }
    void poll();
  }

  async function remove(m: BarMessage) {
    if (!(await confirm('Supprimer ce message ?', 'Il sera remplacé par « Message supprimé ».', 'Supprimer', true))) return;
    try {
      await api(`/chat/messages/${m.id}`, { method: 'DELETE' });
      merge([{ ...m, deleted: true, text: '' }]);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function report(m: BarMessage) {
    try {
      await api(`/chat/messages/${m.id}/report`, { method: 'POST', body: { reason: 'Signalé depuis Le Bar' } });
      notify('Merci 🙏', 'Le message a été signalé aux barmen.');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const isMine = (m: BarMessage) => !!user && m.user?.id === user.id;
  const staff = isStaff(user, 'chat.moderate');
  const muted = isMuted(user);

  function menuActions(m: BarMessage): SheetAction[] {
    const list: SheetAction[] = [];
    const mine = isMine(m);
    if (!m.deleted) {
      list.push({
        icon: '↩️',
        label: 'Répondre',
        onPress: () => {
          setEditing(null);
          setReplyTo(m);
        },
      });
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        list.push({ icon: '📋', label: 'Copier le texte', onPress: () => void navigator.clipboard.writeText(m.text) });
      }
    }
    if (m.user && !mine) {
      const u = m.user;
      list.push({ icon: '👤', label: `Profil de ${u.username}`, onPress: () => router.push(`/profil/${u.id}`) });
      list.push({ icon: '💬', label: 'Message privé', onPress: () => router.push(`/dm/${u.id}?name=${encodeURIComponent(u.username)}`) });
    }
    if (mine && !m.deleted) {
      list.push({
        icon: '✏️',
        label: 'Modifier',
        onPress: () => {
          setReplyTo(null);
          setEditing(m);
          setText(m.text);
        },
      });
    }
    if (!mine && !m.deleted) list.push({ icon: '🚩', label: 'Signaler', onPress: () => void report(m) });
    if ((mine || staff) && !m.deleted) list.push({ icon: '🗑️', label: staff && !mine ? 'Supprimer (modération)' : 'Supprimer', destructive: true, onPress: () => void remove(m) });
    return list;
  }

  const me = user?.username ?? '';
  const list = messages ?? [];
  const wrap = { width: '100%', maxWidth: 780, alignSelf: 'center' } as const;

  return (
    <SafeAreaView style={ui.safe} edges={['top']}>
      <Backdrop />
      <View style={[wrap, { paddingHorizontal: spacing.lg }]}>
        <LargeTitle
          title="Le Bar"
          subtitle={soon ? 'Tout le serveur' : `🟢 ${online} au comptoir`}
          right={
            <>
              {staff ? (
                <IconButton label="Modération" onPress={() => router.push('/moderation')}>
                  🛡️
                </IconButton>
              ) : null}
              <IconButton label="Les potes" onPress={() => router.navigate('/potes')}>
                🤝
              </IconButton>
            </>
          }
        />
      </View>

      {soon ? (
        <View style={[wrap, { paddingHorizontal: spacing.lg, flex: 1 }]}>
          <SoonCard what="Le Bar, la discussion de tout le serveur," />
        </View>
      ) : (
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={[wrap, { paddingHorizontal: spacing.md, paddingBottom: spacing.md }]}
          onScroll={onScroll}
          scrollEventThrottle={64}
          onContentSizeChange={onContentSize}
          keyboardShouldPersistTaps="handled"
        >
          {messages === null ? (
            <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.xxl }} />
          ) : (
            <>
              <View style={{ alignItems: 'center', paddingVertical: spacing.md }}>
                {olderLoading ? (
                  <ActivityIndicator color={colors.accent} />
                ) : canLoadOlder ? (
                  <Pressable onPress={() => void loadOlder()} style={[glass(), { borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 }]}>
                    <Text style={{ color: colors.muted, fontWeight: '700' }}>Messages précédents</Text>
                  </Pressable>
                ) : (
                  <View style={[glass(), { borderRadius: radius.lg, padding: spacing.lg, alignItems: 'center', maxWidth: 420 }]}>
                    <Text style={{ fontSize: 34 }}>🍻 🌭 🏓</Text>
                    <Text style={[ui.h2, { textAlign: 'center', marginTop: 6 }]}>Bienvenue au Bar</Text>
                    <Text style={[ui.p, { color: colors.muted, textAlign: 'center', marginBottom: 0 }]}>
                      Tout le serveur est là. Appui long sur un message pour répondre, réagir ou le signaler. On reste fair-play !
                    </Text>
                  </View>
                )}
              </View>
              {list.map((m, i) => {
                const prev = list[i - 1];
                const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
                const grouped =
                  !!prev && !newDay && !prev.deleted && prev.user?.id === m.user?.id && new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60_000;
                return (
                  <Fragment key={m.id}>
                    {newDay ? <DayPill label={dayLabel(m.createdAt)} /> : null}
                    <Bubble
                      m={m}
                      mine={isMine(m)}
                      grouped={grouped}
                      me={me}
                      onLongPress={() => setMenu(m)}
                      onReact={(emoji) => void react(m, emoji)}
                      onOpenProfile={() => {
                        if (m.user) router.push(`/profil/${m.user.id}`);
                      }}
                    />
                  </Fragment>
                );
              })}
            </>
          )}
        </ScrollView>
      )}

      <View style={[wrap, { paddingBottom: reserve }]}>
        {error ? (
          <View style={{ marginHorizontal: spacing.md }}>
            <ErrorText>{error}</ErrorText>
          </View>
        ) : null}
        {!soon && slow > 0 && !closed ? (
          <Text style={{ color: colors.faint, fontSize: 12, textAlign: 'center', marginBottom: 4 }}>🐢 Mode lent : un message toutes les {slow} s</Text>
        ) : null}
        {soon ? null : closed && !isStaff(user, 'chat.moderate') ? (
          <View style={{ marginHorizontal: spacing.md, padding: spacing.md, borderRadius: radius.md, backgroundColor: 'rgba(245,165,36,0.12)', borderWidth: 1, borderColor: 'rgba(245,165,36,0.4)' }}>
            <Text style={{ color: colors.amberSoft, fontWeight: '800' }}>🔒 Le Bar est fermé</Text>
            <Text style={{ color: colors.muted, marginTop: 2 }}>{closed}</Text>
          </View>
        ) : muted && user?.mutedUntil ? (
          <MutedNotice until={user.mutedUntil} />
        ) : (
          <Composer
            value={text}
            onChange={setText}
            onSend={() => void send()}
            sending={sending}
            placeholder={editing ? 'Modifier ton message…' : 'Paie ta tournée de mots…'}
            top={
              replyTo || editing ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingTop: 6, paddingBottom: 2, gap: 8 }}>
                  <View style={{ width: 3, alignSelf: 'stretch', backgroundColor: colors.accent, borderRadius: 2 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.amberSoft, fontWeight: '700', fontSize: 12 }}>
                      {editing ? '✏️ Modification' : `↩️ Réponse à ${replyTo?.user?.username ?? '…'}`}
                    </Text>
                    <Text numberOfLines={1} style={{ color: colors.muted, fontSize: 13 }}>
                      {(editing ?? replyTo)?.text}
                    </Text>
                  </View>
                  <Pressable
                    accessibilityLabel="Annuler"
                    hitSlop={10}
                    onPress={() => {
                      if (editing) setText('');
                      setEditing(null);
                      setReplyTo(null);
                    }}
                  >
                    <Text style={{ color: colors.muted, fontSize: 18 }}>✕</Text>
                  </Pressable>
                </View>
              ) : null
            }
          />
        )}
      </View>

      <ActionSheet
        visible={!!menu}
        onClose={() => setMenu(null)}
        title={menu?.user ? `Message de ${menu.user.username}` : 'Message'}
        header={
          menu && !menu.deleted ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm }}>
              {REACTIONS.map((e) => {
                const on = menu.reactions.some((r) => r.emoji === e && r.mine);
                return (
                  <Pressable
                    key={e}
                    accessibilityRole="button"
                    accessibilityLabel={`Réagir ${e}`}
                    onPress={() => {
                      haptic();
                      const m = menu;
                      setMenu(null);
                      void react(m, e);
                    }}
                    style={({ pressed }) => ({
                      width: 46,
                      height: 46,
                      borderRadius: 23,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: on ? alpha(colors.accent, 0.25) : 'rgba(255,240,220,0.07)',
                      transform: [{ scale: pressed ? 1.2 : 1 }],
                    })}
                  >
                    <Text style={{ fontSize: 24 }}>{e}</Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null
        }
        actions={menu ? menuActions(menu) : []}
      />
    </SafeAreaView>
  );
}
