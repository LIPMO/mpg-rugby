// 🍺 Le Comptoir : discussion de la ligue + fil d'actu automatique (mercato, résultats, MVP…).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Button, ErrorText, Loading, P } from '../../components/ui';
import { api } from '../../lib/api';
import { setSeen } from '../../lib/seen';
import { colors, radius, spacing } from '../../lib/theme';
import type { LeagueDetail, Message } from '../../lib/types';

const POLL_MS = 8000;

function timeLabel(iso: string) {
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? hm : `${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} ${hm}`;
}

export function ChatTab({ detail, onSeen }: { detail: LeagueDetail; onSeen?: () => void }) {
  const leagueId = detail.league.id;
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const lastId = useRef(0);

  const merge = useCallback(
    (incoming: Message[]) => {
      if (incoming.length === 0) return;
      setMessages((prev) => {
        const map = new Map((prev ?? []).map((m) => [m.id, m]));
        for (const m of incoming) map.set(m.id, m);
        return [...map.values()].sort((a, b) => a.id - b.id);
      });
      lastId.current = Math.max(lastId.current, ...incoming.map((m) => m.id));
      void setSeen(leagueId, lastId.current).then(() => onSeen?.());
    },
    [leagueId, onSeen],
  );

  const poll = useCallback(async () => {
    try {
      const after = lastId.current ? `?after=${lastId.current}` : '';
      const res = await api<Message[]>(`/leagues/${leagueId}/messages${after}`);
      if (!lastId.current) setMessages(res);
      merge(res);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [leagueId, merge]);

  useEffect(() => {
    lastId.current = 0;
    setMessages(null);
    void poll();
    const t = setInterval(() => void poll(), POLL_MS);
    return () => clearInterval(t);
  }, [poll]);

  async function send() {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    setError(null);
    try {
      const m = await api<Message>(`/leagues/${leagueId}/messages`, { method: 'POST', body: { body } });
      setText('');
      merge([m]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  // Les plus récents en haut : pas besoin de faire défiler jusqu'en bas sur mobile.
  const ordered = [...(messages ?? [])].reverse();

  return (
    <View>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end', marginBottom: spacing.md }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Chambre tes adversaires… 🍻"
          placeholderTextColor={colors.faint}
          maxLength={500}
          multiline
          onSubmitEditing={send}
          style={{
            flex: 1,
            minHeight: 44,
            maxHeight: 120,
            backgroundColor: colors.card,
            color: colors.text,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: radius.md,
            paddingHorizontal: spacing.md,
            paddingVertical: 10,
            fontSize: 15,
          }}
        />
        <Button title="Envoyer" onPress={send} loading={sending} disabled={!text.trim()} />
      </View>
      <ErrorText>{error}</ErrorText>
      {messages === null ? <Loading /> : null}
      {messages?.length === 0 ? <P muted>Le comptoir est vide. Lance la première tournée ! 🍺</P> : null}
      {ordered.map((m) =>
        m.kind === 'system' ? (
          <View
            key={m.id}
            style={{
              backgroundColor: '#0c4a6e44',
              borderLeftWidth: 3,
              borderColor: colors.accent,
              borderRadius: radius.sm,
              padding: spacing.md,
              marginBottom: spacing.sm,
            }}
          >
            <Text style={{ color: colors.muted, fontSize: 11, marginBottom: 4 }}>📣 Le speaker du stade • {timeLabel(m.created_at)}</Text>
            <Text style={{ color: colors.text, lineHeight: 20 }}>{m.body}</Text>
          </View>
        ) : (
          <View key={m.id} style={{ alignItems: m.mine ? 'flex-end' : 'flex-start', marginBottom: spacing.sm }}>
            <View
              style={{
                maxWidth: '85%',
                backgroundColor: m.mine ? '#075985' : colors.card,
                borderWidth: 1,
                borderColor: m.mine ? '#0369a1' : colors.border,
                borderRadius: radius.lg,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
              }}
            >
              {!m.mine ? (
                <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 12, marginBottom: 2 }}>{m.team_name ?? 'Ancien manager'}</Text>
              ) : null}
              <Text style={{ color: colors.text, fontSize: 15 }}>{m.body}</Text>
              <Text style={{ color: m.mine ? '#bae6fd' : colors.faint, fontSize: 10, marginTop: 2, textAlign: 'right' }}>{timeLabel(m.created_at)}</Text>
            </View>
          </View>
        ),
      )}
    </View>
  );
}
