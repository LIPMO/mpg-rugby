// 🍺 Le Comptoir : discussion de la ligue + fil d'actu automatique (mercato, résultats, MVP, succès…).
// v0.4 : réactions emoji, réponses avec citation, sondages, mentions @Équipe, écussons.
import { router } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { TeamBadge } from '../../components/TeamBadge';
import { Button, ErrorText, Loading, P, Row } from '../../components/ui';
import { api } from '../../lib/api';
import { setSeen } from '../../lib/seen';
import { colors, radius, spacing } from '../../lib/theme';
import { plural, typo } from '../../lib/typo';
import type { LeagueDetail } from '../../lib/types';
import { REACTIONS, type Reaction, type SocialMessage } from '../../lib/types-social';

const POLL_MS = 8000;

function timeLabel(iso: string) {
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const hm = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return sameDay ? hm : `${d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} ${hm}`;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Met en évidence les @NomÉquipe (en or si c'est moi qu'on mentionne). */
function MessageBody({ body, teams, myTeam, color }: { body: string; teams: string[]; myTeam: string; color: string }) {
  const re = useMemo(
    () => (teams.length ? new RegExp(`(@(?:${[...teams].sort((a, b) => b.length - a.length).map(escapeRe).join('|')}))`, 'giu') : null),
    [teams],
  );
  if (!re) return <Text style={{ color, fontSize: 15, lineHeight: 20 }}>{body}</Text>;
  const parts = body.split(re);
  return (
    <Text style={{ color, fontSize: 15, lineHeight: 20 }}>
      {parts.map((part, i) => {
        if (i % 2 === 0) return part;
        const me = part.slice(1).toLocaleLowerCase('fr') === myTeam.toLocaleLowerCase('fr');
        return (
          <Text key={i} style={{ fontWeight: '800', color: me ? colors.onAccent : colors.accent, backgroundColor: me ? colors.gold : 'rgba(245,165,36,0.18)', borderRadius: 4 }}>
            {part}
          </Text>
        );
      })}
    </Text>
  );
}

export function ChatTab({ detail, onSeen }: { detail: LeagueDetail; onSeen?: () => void }) {
  const leagueId = detail.league.id;
  const [messages, setMessages] = useState<SocialMessage[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<SocialMessage | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const lastId = useRef(0);

  const otherTeams = useMemo(() => detail.members.filter((m) => m.id !== detail.me.id), [detail.members, detail.me.id]);
  const allTeams = useMemo(() => detail.members.map((m) => m.team_name), [detail.members]);

  const merge = useCallback(
    (incoming: SocialMessage[]) => {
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

  // On recharge les 60 derniers messages à chaque passage : réactions et votes restent à jour.
  const poll = useCallback(async () => {
    try {
      const res = await api<SocialMessage[]>(`/leagues/${leagueId}/messages`);
      if (!lastId.current) setMessages(res);
      merge(res);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [leagueId, merge]);

  useEffect(() => {
    // Changement de ligue : le premier chargement remplace toute la liste (voir poll).
    lastId.current = 0;
    const first = setTimeout(() => void poll(), 0);
    const t = setInterval(() => void poll(), POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [poll]);

  async function send() {
    const body = text.trim();
    if (!body) return;
    setSending(true);
    setError(null);
    try {
      const m = await api<SocialMessage>(`/leagues/${leagueId}/messages`, { method: 'POST', body: { body, replyTo: replyTo?.id ?? null } });
      setText('');
      setReplyTo(null);
      merge([m]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  async function action(path: string, body?: unknown) {
    setError(null);
    try {
      merge([await api<SocialMessage>(`/leagues/${leagueId}${path}`, { method: 'POST', body: body ?? {} })]);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  const react = (m: SocialMessage, emoji: Reaction) => action(`/messages/${m.id}/reactions`, { emoji });

  // Autocomplétion : « @ » suivi du début d'un nom d'équipe, en fin de saisie.
  const mentionQuery = /(?:^|\s)@([^@\n]{0,40})$/u.exec(text)?.[1];
  const suggestions =
    mentionQuery !== undefined
      ? otherTeams.filter((m) => m.team_name.toLocaleLowerCase('fr').startsWith(mentionQuery.toLocaleLowerCase('fr'))).slice(0, 5)
      : [];
  function pickMention(team: string) {
    setText((t) => t.replace(/@([^@\n]{0,40})$/u, `@${team} `));
  }

  const openProfile = (memberId: number | null) => {
    if (memberId) router.push(`/manager/${leagueId}/${memberId}`);
  };

  // Les plus récents en haut : pas besoin de faire défiler jusqu'en bas sur mobile.
  const ordered = [...(messages ?? [])].reverse();

  return (
    <View>
      {replyTo ? (
        <Row style={{ backgroundColor: colors.card, borderLeftWidth: 3, borderColor: colors.accent, borderRadius: radius.sm, padding: spacing.sm, marginBottom: spacing.xs }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.accent, fontSize: 12, fontWeight: '700' }}>
              ↩️ Réponse à {replyTo.kind === 'system' ? 'Le speaker du stade' : (replyTo.team_name ?? 'Ancien manager')}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>
              {replyTo.body}
            </Text>
          </View>
          <Pressable onPress={() => setReplyTo(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel="Annuler la réponse">
            <Text style={{ color: colors.muted, fontSize: 18 }}>✕</Text>
          </Pressable>
        </Row>
      ) : null}
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end', marginBottom: suggestions.length ? spacing.xs : spacing.sm }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder="Chambre tes adversaires… (@ pour mentionner) 🍻"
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
      {suggestions.length ? (
        <Row style={{ flexWrap: 'wrap', marginBottom: spacing.sm }}>
          {suggestions.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => pickMention(m.team_name)}
              accessibilityRole="button"
              accessibilityLabel={`Mentionner ${m.team_name}`}
              style={{ backgroundColor: 'rgba(245,165,36,0.18)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}
            >
              <Text style={{ color: colors.accent, fontWeight: '700' }}>@{m.team_name}</Text>
            </Pressable>
          ))}
        </Row>
      ) : null}
      <Row style={{ marginBottom: spacing.md }}>
        <Button small variant="secondary" title={pollOpen ? '✕ Fermer le sondage' : '📊 Lancer un sondage'} onPress={() => setPollOpen((o) => !o)} />
      </Row>
      {pollOpen ? (
        <PollComposer
          onSubmit={async (question, options) => {
            const m = await api<SocialMessage>(`/leagues/${leagueId}/polls`, { method: 'POST', body: { question, options } });
            merge([m]);
            setPollOpen(false);
          }}
        />
      ) : null}
      <ErrorText>{error}</ErrorText>
      {messages === null ? <Loading /> : null}
      {messages?.length === 0 ? <P muted>Le comptoir est vide. Lance la première tournée ! 🍺</P> : null}
      {ordered.map((m) => {
        const isSelected = selected === m.id;
        const toggle = () => setSelected(isSelected ? null : m.id);
        const extras = (
          <>
            {m.reply_to ? <Quote reply={m.reply_to} mine={m.mine} /> : null}
            {m.poll ? (
              <PollCard poll={m.poll} onVote={(i) => action(`/polls/${m.poll!.id}/vote`, { option: i })} onClose={() => action(`/polls/${m.poll!.id}/close`)} />
            ) : null}
          </>
        );
        const footer = (
          <>
            <Reactions m={m} onReact={(e) => react(m, e)} />
            {isSelected ? (
              <ActionBar
                onReact={(e) => {
                  void react(m, e);
                  setSelected(null);
                }}
                onReply={() => {
                  setReplyTo(m);
                  setSelected(null);
                }}
              />
            ) : null}
          </>
        );
        if (m.kind === 'system') {
          return (
            <View key={m.id} style={{ marginBottom: spacing.sm }}>
              <Pressable
                onPress={toggle}
                accessibilityHint="Touche pour réagir ou répondre"
                style={{ backgroundColor: 'rgba(245,165,36,0.1)', borderLeftWidth: 3, borderColor: colors.accent, borderRadius: radius.sm, padding: spacing.md }}
              >
                <Text style={{ color: colors.muted, fontSize: 11, marginBottom: 4 }}>📣 Le speaker du stade • {timeLabel(m.created_at)}</Text>
                <Text style={{ color: colors.text, lineHeight: 20 }}>{typo(m.body)}</Text>
              </Pressable>
              {footer}
            </View>
          );
        }
        return (
          <View key={m.id} style={{ alignItems: m.mine ? 'flex-end' : 'flex-start', marginBottom: spacing.sm }}>
            <Row style={{ alignItems: 'flex-start', maxWidth: '92%', flexDirection: m.mine ? 'row-reverse' : 'row' }}>
              {!m.mine ? (
                <Pressable onPress={() => openProfile(m.member_id)} accessibilityRole="button" accessibilityLabel={`Profil de ${m.team_name ?? 'ce manager'}`}>
                  <TeamBadge team={m} size={28} style={{ marginTop: 2 }} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={toggle}
                accessibilityHint="Touche pour réagir ou répondre"
                style={{
                  flexShrink: 1,
                  backgroundColor: m.mine ? 'rgba(245,165,36,0.22)' : colors.card,
                  borderWidth: 1,
                  borderColor: m.mine ? 'rgba(245,165,36,0.55)' : colors.border,
                  borderRadius: radius.lg,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                }}
              >
                {!m.mine ? (
                  <Text onPress={() => openProfile(m.member_id)} style={{ color: colors.accent, fontWeight: '700', fontSize: 12, marginBottom: 2 }}>
                    {m.team_name ?? 'Ancien manager'}
                  </Text>
                ) : null}
                {extras}
                {m.poll ? null : <MessageBody body={m.body} teams={allTeams} myTeam={detail.me.team_name} color={colors.text} />}
                <Text style={{ color: m.mine ? colors.amberSoft : colors.faint, fontSize: 10, marginTop: 2, textAlign: 'right' }}>{timeLabel(m.created_at)}</Text>
              </Pressable>
            </Row>
            {footer}
          </View>
        );
      })}
    </View>
  );
}

function Quote({ reply, mine }: { reply: NonNullable<SocialMessage['reply_to']>; mine: boolean }) {
  return (
    <View style={{ borderLeftWidth: 3, borderColor: mine ? colors.amberSoft : colors.accent, backgroundColor: 'rgba(0,0,0,0.25)', borderRadius: 4, padding: 6, marginBottom: 4 }}>
      <Text style={{ color: mine ? colors.amberSoft : colors.accent, fontSize: 11, fontWeight: '700' }}>{reply.team_name ?? '—'}</Text>
      <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={2}>
        {reply.body}
      </Text>
    </View>
  );
}

function Reactions({ m, onReact }: { m: SocialMessage; onReact: (e: Reaction) => void }) {
  if (!m.reactions.length) return null;
  return (
    <Row style={{ flexWrap: 'wrap', gap: 4, marginTop: 3, justifyContent: m.mine ? 'flex-end' : 'flex-start' }}>
      {m.reactions.map((r) => (
        <Pressable
          key={r.emoji}
          onPress={() => onReact(r.emoji)}
          accessibilityRole="button"
          accessibilityLabel={`${r.emoji} ${plural(r.count, 'réaction')}${r.mine ? ', dont la tienne : touche pour la retirer' : ''}`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 3,
            borderRadius: 999,
            paddingHorizontal: 7,
            paddingVertical: 2,
            borderWidth: 1,
            borderColor: r.mine ? colors.accent : colors.border,
            backgroundColor: r.mine ? 'rgba(245,165,36,0.18)' : colors.card,
          }}
        >
          <Text style={{ fontSize: 13 }}>{r.emoji}</Text>
          <Text style={{ color: colors.text, fontSize: 12, fontWeight: '700' }}>{r.count}</Text>
        </Pressable>
      ))}
    </Row>
  );
}

function ActionBar({ onReact, onReply }: { onReact: (e: Reaction) => void; onReply: () => void }) {
  return (
    <Row style={{ backgroundColor: colors.cardAlt, borderRadius: 999, paddingHorizontal: spacing.sm, paddingVertical: 4, marginTop: 4, gap: 2, alignSelf: 'center' }}>
      {REACTIONS.map((e) => (
        <Pressable key={e} onPress={() => onReact(e)} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Réagir ${e}`} style={{ padding: 4 }}>
          <Text style={{ fontSize: 20 }}>{e}</Text>
        </Pressable>
      ))}
      <Pressable onPress={onReply} accessibilityRole="button" accessibilityLabel="Répondre à ce message" style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
        <Text style={{ color: colors.accent, fontWeight: '700' }}>↩️ Répondre</Text>
      </Pressable>
    </Row>
  );
}

function PollCard({ poll, onVote, onClose }: { poll: NonNullable<SocialMessage['poll']>; onVote: (i: number) => void; onClose: () => void }) {
  const max = Math.max(1, ...poll.options.map((o) => o.votes));
  return (
    <View style={{ minWidth: 220, marginBottom: 2 }}>
      <Text style={{ color: colors.text, fontWeight: '800', fontSize: 15, marginBottom: 6 }}>📊 {poll.question}</Text>
      {poll.options.map((o, i) => {
        const pct = poll.total ? Math.round((o.votes / poll.total) * 100) : 0;
        const mine = poll.myVote === i;
        const leading = poll.closed && o.votes === max && o.votes > 0;
        return (
          <Pressable
            key={i}
            disabled={poll.closed}
            onPress={() => onVote(i)}
            accessibilityRole="button"
            accessibilityLabel={`${o.label} : ${plural(o.votes, 'vote')}${mine ? ', ton choix' : ''}`}
            style={{ marginBottom: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: mine ? colors.accent : colors.border, overflow: 'hidden' }}
          >
            <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${pct}%`, backgroundColor: mine ? 'rgba(245,165,36,0.55)' : 'rgba(255,255,255,0.12)' }} />
            <Row style={{ paddingHorizontal: 8, paddingVertical: 6, justifyContent: 'space-between' }}>
              <Text style={{ color: colors.text, flexShrink: 1, fontWeight: mine || leading ? '700' : '400' }}>
                {leading ? '🏆 ' : mine ? '✓ ' : ''}
                {o.label}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>
                {pct} % ({o.votes})
              </Text>
            </Row>
          </Pressable>
        );
      })}
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: colors.faint, fontSize: 11 }}>
          {plural(poll.total, 'vote')} • {poll.closed ? 'sondage clos' : poll.myVote === null ? 'touche un choix pour voter' : 'tu peux changer d’avis'}
        </Text>
        {poll.isAuthor && !poll.closed ? (
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Clore le sondage" hitSlop={6}>
            <Text style={{ color: colors.warning, fontSize: 12, fontWeight: '700' }}>🔒 Clore</Text>
          </Pressable>
        ) : null}
      </Row>
    </View>
  );
}

function PollComposer({ onSubmit }: { onSubmit: (question: string, options: string[]) => Promise<void> }) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const input = (props: { value: string; onChangeText: (t: string) => void; placeholder: string; maxLength: number }): ReactNode => (
    <TextInput
      {...props}
      placeholderTextColor={colors.faint}
      style={{
        flex: 1,
        backgroundColor: colors.field,
        color: colors.text,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: radius.sm,
        paddingHorizontal: spacing.sm,
        paddingVertical: 8,
        marginBottom: spacing.xs,
      }}
    />
  );
  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(question.trim(), filled);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <View style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md }}>
      <Text style={{ color: colors.text, fontWeight: '700', marginBottom: spacing.sm }}>📊 Nouveau sondage</Text>
      <Row>{input({ value: question, onChangeText: setQuestion, placeholder: 'Ta question (ex. Où on fête la victoire ?)', maxLength: 200 })}</Row>
      {options.map((o, i) => (
        <Row key={i}>
          {input({ value: o, onChangeText: (t) => setOptions((prev) => prev.map((x, j) => (j === i ? t : x))), placeholder: `Choix ${i + 1}`, maxLength: 60 })}
          {options.length > 2 ? (
            <Pressable
              onPress={() => setOptions((prev) => prev.filter((_, j) => j !== i))}
              accessibilityRole="button"
              accessibilityLabel={`Retirer le choix ${i + 1}`}
              hitSlop={8}
              style={{ paddingHorizontal: 6 }}
            >
              <Text style={{ color: colors.danger, fontSize: 16 }}>✕</Text>
            </Pressable>
          ) : null}
        </Row>
      ))}
      {options.length < 6 ? <Button small variant="ghost" title="＋ Ajouter un choix" onPress={() => setOptions((prev) => [...prev, ''])} /> : null}
      <ErrorText>{error}</ErrorText>
      <Button title="Publier le sondage" onPress={submit} loading={busy} disabled={question.trim().length < 3 || filled.length < 2} style={{ marginTop: spacing.sm }} />
    </View>
  );
}
