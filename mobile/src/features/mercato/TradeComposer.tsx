// Fenêtre « Proposer un échange » : mes joueurs ↔ ses joueurs, + une somme facultative dans un sens.
import { useState } from 'react';
import { Modal, ScrollView, Text, View } from 'react-native';
import { Button, Card, ErrorText, H2, Input, Loading, P, Row, Segmented } from '../../components/ui';
import { api } from '../../lib/api';
import { playerName } from '../../lib/rules';
import { colors, panel, spacing } from '../../lib/theme';
import type { LeagueDetail, RosterPlayer } from '../../lib/types';
import type { Trade } from '../../lib/types-mercato';
import { useApi } from '../../lib/useApi';
import { Chip } from './common';

export interface TradeDraft {
  toMemberId?: number;
  requestedPlayerIds?: number[];
}

export function TradeComposer({
  detail,
  draft,
  onClose,
  onDone,
}: {
  detail: LeagueDetail;
  /** Brouillon de départ (équipe et joueurs demandés pré-remplis). Monter le composant = ouvrir la fenêtre. */
  draft: TradeDraft;
  onClose: () => void;
  onDone: (t: Trade) => void;
}) {
  const leagueId = detail.league.id;
  const others = detail.members.filter((m) => m.id !== detail.me.id);
  // Le composant est monté à chaque ouverture : l'état initial vient du brouillon.
  const [to, setTo] = useState<number | null>(draft.toMemberId ?? others[0]?.id ?? null);
  const [offered, setOffered] = useState<number[]>([]);
  const [requested, setRequested] = useState<number[]>(draft.requestedPlayerIds ?? []);
  const [cashDir, setCashDir] = useState<'none' | 'give' | 'ask'>('none');
  const [cash, setCash] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mine = useApi<{ players: RosterPlayer[] }>(`/leagues/${leagueId}/roster`);
  const theirs = useApi<{ players: RosterPlayer[] }>(to ? `/leagues/${leagueId}/roster?memberId=${to}` : null);

  function changeTeam(id: number) {
    setTo(id);
    setRequested([]);
  }

  const toggle = (list: number[], set: (l: number[]) => void, id: number) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  async function submit() {
    if (!to) return;
    const amount = Number(cash || 0);
    setBusy(true);
    setError(null);
    try {
      const t = await api<Trade>(`/leagues/${leagueId}/trades`, {
        method: 'POST',
        body: {
          toMemberId: to,
          offeredPlayerIds: offered,
          requestedPlayerIds: requested,
          cash: cashDir === 'give' ? amount : cashDir === 'ask' ? -amount : 0,
          message: message.trim() || undefined,
        },
      });
      onDone(t);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const teamName = others.find((m) => m.id === to)?.team_name ?? '…';

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: spacing.lg }}>
        <View style={{ width: '100%', maxWidth: 560, maxHeight: '92%', alignSelf: 'center' }}>
          <Card style={{ ...panel(), flexShrink: 1 }}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <H2>🤝 Proposer un échange</H2>
              {others.length === 0 ? <P muted>Personne d’autre dans la ligue pour l’instant.</P> : null}
              <Text style={{ color: colors.muted, fontSize: 12 }}>Avec</Text>
              <Segmented<string>
                value={String(to ?? '')}
                onChange={(v) => changeTeam(Number(v))}
                options={others.map((m) => ({ value: String(m.id), label: m.team_name }))}
              />

              <Text style={{ color: colors.text, fontWeight: '700', marginTop: spacing.md, marginBottom: spacing.xs }}>Tu donnes ({offered.length})</Text>
              {mine.loading && !mine.data ? <Loading /> : null}
              <Row style={{ flexWrap: 'wrap', gap: spacing.xs }}>
                {mine.data?.players.map((p) => (
                  <Chip
                    key={p.id}
                    label={`${p.position} ${playerName(p)}`}
                    selected={offered.includes(p.id)}
                    onPress={() => toggle(offered, setOffered, p.id)}
                    accessibilityLabel={`Donner ${p.first_name} ${p.last_name}`}
                  />
                ))}
              </Row>
              {mine.data?.players.length === 0 ? <P muted>Ton effectif est vide.</P> : null}

              <Text style={{ color: colors.text, fontWeight: '700', marginTop: spacing.md, marginBottom: spacing.xs }}>
                Tu demandes à {teamName} ({requested.length})
              </Text>
              {theirs.loading && !theirs.data ? <Loading /> : null}
              <Row style={{ flexWrap: 'wrap', gap: spacing.xs }}>
                {theirs.data?.players.map((p) => (
                  <Chip
                    key={p.id}
                    label={`${p.position} ${playerName(p)}`}
                    selected={requested.includes(p.id)}
                    onPress={() => toggle(requested, setRequested, p.id)}
                    accessibilityLabel={`Demander ${p.first_name} ${p.last_name}`}
                  />
                ))}
              </Row>
              {theirs.data?.players.length === 0 ? <P muted>Son effectif est vide.</P> : null}

              <Text style={{ color: colors.text, fontWeight: '700', marginTop: spacing.md, marginBottom: spacing.xs }}>Un peu d’argent pour équilibrer ?</Text>
              <Segmented<'none' | 'give' | 'ask'>
                value={cashDir}
                onChange={setCashDir}
                options={[
                  { value: 'none', label: 'Sans argent' },
                  { value: 'give', label: '💸 Je verse' },
                  { value: 'ask', label: '💰 Je demande' },
                ]}
              />
              {cashDir !== 'none' ? (
                <Input
                  label={cashDir === 'give' ? `Somme que tu verses à ${teamName}` : `Somme que ${teamName} te verse`}
                  value={cash}
                  onChangeText={(t) => setCash(t.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad"
                  placeholder="0"
                />
              ) : null}
              <Input label="Petit mot (facultatif)" value={message} onChangeText={setMessage} maxLength={280} placeholder="Allez, on tope là ?" />
              <ErrorText>{error}</ErrorText>
              <Button
                title="Envoyer l’offre"
                onPress={submit}
                loading={busy}
                disabled={!to || offered.length + requested.length === 0 || (cashDir !== 'none' && !Number(cash))}
              />
              <Button title="Annuler" variant="ghost" onPress={onClose} />
            </ScrollView>
          </Card>
        </View>
      </View>
    </Modal>
  );
}
