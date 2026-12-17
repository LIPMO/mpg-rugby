// 💬 Messages privés : la liste des conversations.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, Empty, ErrorText, FadeIn, IconButton, Loading, RoleBadge, Screen, UserAvatar, styles as ui } from '../components/ui';
import { isSoon, SoonCard } from '../features/community/common';
import { api } from '../lib/api';
import { ago, refreshCommunity } from '../lib/community';
import { colors, fonts, spacing } from '../lib/theme';
import type { Conversation } from '../lib/types-community';

export default function MessagesScreen() {
  const [list, setList] = useState<Conversation[] | null>(null);
  const [soon, setSoon] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<{ conversations: Conversation[] }>('/dm');
      setList(r.conversations ?? []);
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
      void refreshCommunity();
      const t = setInterval(() => void load(), 10_000);
      return () => clearInterval(t);
    }, [load]),
  );

  const unread = list?.reduce((s, c) => s + (c.unread || 0), 0) ?? 0;

  return (
    <Screen
      title="Messages"
      subtitle={unread ? `${unread} non lu${unread > 1 ? 's' : ''}` : 'En privé, entre potes'}
      right={
        <IconButton label="Nouveau message" onPress={() => router.navigate('/potes')}>
          ✏️
        </IconButton>
      }
      refreshing={refreshing}
      onRefresh={async () => {
        setRefreshing(true);
        await load();
        setRefreshing(false);
      }}
    >
      <ErrorText>{error}</ErrorText>
      {soon ? (
        <SoonCard what="Les messages privés" />
      ) : list === null ? (
        <Loading />
      ) : list.length === 0 ? (
        <Card>
          <Empty emoji="📨" title="Aucune conversation" text="Va voir tes potes, ou trouve un joueur dans l’annuaire pour lui écrire en privé.">
            <Button title="🤝 Voir les potes" onPress={() => router.navigate('/potes')} style={{ marginTop: spacing.md, alignSelf: 'stretch' }} />
          </Empty>
        </Card>
      ) : (
        <Card style={{ padding: 6 }}>
          {list.map((c, i) => (
            <FadeIn key={c.user.id} delay={Math.min(i, 8) * 30}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Conversation avec ${c.user.username}${c.unread ? `, ${c.unread} non lus` : ''}`}
                onPress={() => router.push(`/dm/${c.user.id}?name=${encodeURIComponent(c.user.username)}`)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  padding: spacing.md,
                  borderRadius: 16,
                  backgroundColor: pressed ? 'rgba(255,240,220,0.08)' : 'transparent',
                })}
              >
                <UserAvatar name={c.user.username} size={48} online={c.user.online} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text numberOfLines={1} style={{ color: colors.text, fontWeight: c.unread ? '800' : '700', fontSize: 16, flexShrink: 1, fontFamily: fonts.family }}>
                      {c.user.username}
                    </Text>
                    <RoleBadge role={c.user.role} />
                    <Text style={{ color: colors.faint, fontSize: 12, marginLeft: 'auto' }}>{c.lastMessage ? ago(c.lastMessage.createdAt) : ''}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
                    <Text numberOfLines={1} style={[ui.p, { marginBottom: 0, flex: 1, color: c.unread ? colors.text : colors.muted, fontSize: 14 }]}>
                      {c.lastMessage ? `${c.lastMessage.fromMe ? 'Toi : ' : ''}${c.lastMessage.text}` : 'Nouvelle conversation'}
                    </Text>
                    {c.unread ? (
                      <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                        <Text style={{ color: colors.onAccent, fontWeight: '800', fontSize: 12 }}>{c.unread > 99 ? '99+' : c.unread}</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            </FadeIn>
          ))}
        </Card>
      )}
    </Screen>
  );
}
