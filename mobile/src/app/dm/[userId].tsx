// 💬 Conversation privée avec un pote.
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Fragment, useCallback, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, type ScrollViewInstance, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Backdrop, Button, ErrorText, UserAvatar, styles as ui } from '../../components/ui';
import { Composer, DayPill, isSoon, SoonCard } from '../../features/community/common';
import { api } from '../../lib/api';
import { clock, dayLabel, refreshCommunity } from '../../lib/community';
import { colors, fonts, glass, spacing } from '../../lib/theme';
import type { DirectMessage } from '../../lib/types-community';

export default function DmScreen() {
  const { userId, name } = useLocalSearchParams<{ userId: string; name?: string }>();
  const id = Number(userId);
  const [messages, setMessages] = useState<DirectMessage[] | null>(null);
  const [soon, setSoon] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [canWrite, setCanWrite] = useState(true);
  const scroll = useRef<ScrollViewInstance>(null);
  const lastId = useRef(0);

  const merge = useCallback((incoming: DirectMessage[]) => {
    if (!incoming.length) return;
    lastId.current = Math.max(lastId.current, ...incoming.map((m) => m.id));
    setMessages((prev) => {
      const map = new Map((prev ?? []).map((m) => [m.id, m]));
      for (const m of incoming) map.set(m.id, m);
      return [...map.values()].sort((a, b) => a.id - b.id);
    });
  }, []);

  const load = useCallback(async () => {
    try {
      const q = lastId.current ? `?after=${lastId.current}` : '';
      const r = await api<{ messages: DirectMessage[]; canWrite?: boolean }>(`/dm/${id}/messages${q}`);
      if (r.canWrite !== undefined) setCanWrite(r.canWrite);
      if (!lastId.current) setMessages(r.messages ?? []);
      merge(r.messages ?? []);
      setError(null);
      if ((r.messages ?? []).some((m) => !m.fromMe)) void refreshCommunity();
    } catch (e) {
      if (isSoon(e)) setSoon(true);
      else setError((e as Error).message);
      setMessages((p) => p ?? []);
    }
  }, [id, merge]);

  useFocusEffect(
    useCallback(() => {
      lastId.current = 0;
      void load().then(() => refreshCommunity());
      const t = setInterval(() => void load(), 3000);
      return () => clearInterval(t);
    }, [load]),
  );

  async function send() {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    try {
      const m = await api<DirectMessage | { ok: boolean }>(`/dm/${id}/messages`, { method: 'POST', body: { text: body } });
      setText('');
      if (m && 'id' in m) merge([m]);
      else void load();
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  const title = name ? String(name) : 'Message privé';
  const list = messages ?? [];
  const lastMine = [...list].reverse().find((m) => m.fromMe);

  return (
    <SafeAreaView style={ui.safe} edges={['bottom']}>
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <Pressable accessibilityRole="button" accessibilityLabel={`Profil de ${title}`} onPress={() => router.push(`/profil/${id}`)} hitSlop={8}>
              <UserAvatar name={title} size={32} />
            </Pressable>
          ),
        }}
      />
      <Backdrop />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {soon ? (
          <View style={{ padding: spacing.lg, width: '100%', maxWidth: 780, alignSelf: 'center' }}>
            <SoonCard what="Les messages privés" />
          </View>
        ) : (
          <ScrollView
            ref={scroll}
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: spacing.md, width: '100%', maxWidth: 780, alignSelf: 'center', flexGrow: 1 }}
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
            keyboardShouldPersistTaps="handled"
          >
            {messages === null ? (
              <ActivityIndicator color={colors.accent} style={{ marginTop: spacing.xxl }} />
            ) : list.length === 0 ? (
              <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl }}>
                <UserAvatar name={title} size={72} />
                <Text style={[ui.h2, { marginTop: spacing.md }]}>{title}</Text>
                <Text style={[ui.p, { color: colors.muted, textAlign: 'center' }]}>Lance la conversation : un pronostic, une vanne, une invitation à l’apéro…</Text>
              </View>
            ) : (
              list.map((m, i) => {
                const prev = list[i - 1];
                const newDay = !prev || new Date(prev.createdAt).toDateString() !== new Date(m.createdAt).toDateString();
                const grouped = !!prev && !newDay && prev.fromMe === m.fromMe;
                return (
                  <Fragment key={m.id}>
                    {newDay ? <DayPill label={dayLabel(m.createdAt)} /> : null}
                    <View style={{ alignItems: m.fromMe ? 'flex-end' : 'flex-start', marginTop: grouped ? 3 : spacing.sm }}>
                      <View
                        style={[
                          { maxWidth: '80%', borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9 },
                          m.fromMe ? { backgroundColor: colors.accent, borderBottomRightRadius: 6 } : [glass(true), { borderBottomLeftRadius: 6 }],
                        ]}
                      >
                        <Text selectable style={{ color: m.fromMe ? colors.onAccent : colors.text, fontSize: 15.5, lineHeight: 21, fontFamily: fonts.family }}>
                          {m.text}
                        </Text>
                        <Text style={{ color: m.fromMe ? 'rgba(42,22,7,0.65)' : colors.faint, fontSize: 11, marginTop: 3, alignSelf: 'flex-end' }}>{clock(m.createdAt)}</Text>
                      </View>
                      {lastMine && m.id === lastMine.id ? (
                        <Text style={{ color: colors.faint, fontSize: 11, marginTop: 3, marginRight: 4 }}>{m.readAt ? 'Vu ✓✓' : 'Envoyé ✓'}</Text>
                      ) : null}
                    </View>
                  </Fragment>
                );
              })
            )}
          </ScrollView>
        )}
        <View style={{ width: '100%', maxWidth: 780, alignSelf: 'center', paddingBottom: spacing.sm }}>
          {error ? (
            <View style={{ marginHorizontal: spacing.md }}>
              <ErrorText>{error}</ErrorText>
            </View>
          ) : null}
          {soon ? null : canWrite ? (
            <Composer value={text} onChange={setText} onSend={() => void send()} sending={sending} placeholder={`Écrire à ${title}…`} />
          ) : (
            <View style={{ marginHorizontal: spacing.md, padding: spacing.md, borderRadius: 18, backgroundColor: 'rgba(245,165,36,0.1)', borderWidth: 1, borderColor: 'rgba(245,165,36,0.35)' }}>
              <Text style={{ color: colors.amberSoft, fontWeight: '800' }}>🤝 Les messages privés, c’est entre potes</Text>
              <Text style={{ color: colors.muted, marginTop: 2, marginBottom: spacing.sm }}>Ajoute {title} en pote pour pouvoir lui écrire.</Text>
              <Button title="Voir son profil" variant="secondary" small onPress={() => router.push(`/profil/${id}`)} />
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
