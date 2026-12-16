import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Button, Card, ErrorText, H2, InfoBox, Loading, P, Row, Segmented } from '../../components/ui';
import { api } from '../../lib/api';
import { notify } from '../../lib/dialog';
import { CARD_INFO, formatDate, playerName, POSITION_LABELS, SLOT_NAMES, SLOT_POSITIONS } from '../../lib/rules';
import { colors, radius, spacing } from '../../lib/theme';
import type { CardId, LeagueDetail, LineupState, RosterPlayer } from '../../lib/types';
import { useApi } from '../../lib/useApi';
import { RugbyPitch } from './RugbyPitch';

const GROUPS = [
  { title: 'Avants', slots: [1, 2, 3, 4, 5, 6, 7, 8] },
  { title: 'Trois-quarts', slots: [9, 10, 11, 12, 13, 14, 15] },
  { title: 'Banc (remplaçants)', slots: [16, 17, 18, 19, 20, 21, 22, 23] },
];

const isForward = (p: RosterPlayer) => ['PIL', 'TAL', '2L', '3L'].includes(p.position);

export function LineupTab({ detail }: { detail: LeagueDetail }) {
  const leagueId = detail.league.id;
  const [gameweek, setGameweek] = useState<number | null>(null);
  const lineup = useApi<LineupState>(detail.league.status === 'mercato' ? null : `/leagues/${leagueId}/lineup${gameweek ? `?gameweek=${gameweek}` : ''}`);
  const [slots, setSlots] = useState<Record<string, number | null>>({});
  const [card, setCard] = useState<CardId | null>(null);
  const [picking, setPicking] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [view, setView] = useState<'terrain' | 'liste'>('terrain');

  useEffect(() => {
    if (lineup.data) {
      setSlots(lineup.data.slots);
      setCard(lineup.data.card);
      setDirty(false);
    }
  }, [lineup.data]);

  if (detail.league.status === 'mercato') {
    return <InfoBox tone="warning">La compo s’ouvre quand le président lance la saison. En attendant : mercato !</InfoBox>;
  }
  const l = lineup.data;
  if (!l) return lineup.loading ? <Loading /> : <ErrorText>{lineup.error}</ErrorText>;

  const byId = new Map(l.roster.map((p) => [p.id, p]));
  const slotOf = new Map(Object.entries(slots).filter(([, v]) => v).map(([k, v]) => [v as number, Number(k)]));
  const locked = l.locked;

  function assign(slot: number, playerId: number | null) {
    setSlots((prev) => {
      const next = { ...prev };
      if (playerId) {
        for (const [k, v] of Object.entries(next)) if (v === playerId) next[k] = null;
      }
      next[String(slot)] = playerId;
      return next;
    });
    setDirty(true);
    setPicking(null);
  }

  function autoFill() {
    const used = new Set<number>();
    const next: Record<string, number | null> = {};
    const pool = [...l!.roster];
    for (let s = 1; s <= 15; s++) {
      for (const pos of SLOT_POSITIONS[s]) {
        const p = pool.find((x) => !used.has(x.id) && x.position === pos);
        if (p) {
          next[String(s)] = p.id;
          used.add(p.id);
          break;
        }
      }
    }
    // Banc : 4 avants puis 4 trois-quarts si possible
    const rest = pool.filter((p) => !used.has(p.id));
    const bench = [...rest.filter(isForward).slice(0, 4), ...rest.filter((p) => !isForward(p)).slice(0, 4)];
    for (const p of rest) if (bench.length < 8 && !bench.includes(p)) bench.push(p);
    bench.slice(0, 8).forEach((p, i) => (next[String(16 + i)] = p.id));
    setSlots(next);
    setDirty(true);
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const saved = await api<LineupState>(`/leagues/${leagueId}/lineup`, { method: 'PUT', body: { gameweek: l!.gameweek.number, slots, card } });
      lineup.setData(saved);
      notify('Compo enregistrée ✅', `Tu peux la modifier jusqu’au ${formatDate(saved.gameweek.first_kickoff)}.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const filled = Object.entries(slots).filter(([k, v]) => v && Number(k) <= 15).length;
  const eligible = (slot: number) => (slot <= 15 ? l.roster.filter((p) => SLOT_POSITIONS[slot].includes(p.position)) : l.roster);

  return (
    <View>
      {l.leagueGameweeks.length > 1 ? (
        <Segmented<string>
          value={String(l.gameweek.number)}
          onChange={(v) => setGameweek(Number(v))}
          options={l.leagueGameweeks.map((g) => ({ value: String(g), label: `J${g}` }))}
        />
      ) : null}
      <Card style={{ marginTop: spacing.sm }}>
        <H2>{l.gameweek.label}</H2>
        {l.fixture ? (
          <P>
            🆚 {l.fixture.home_team} — {l.fixture.away_team}
          </P>
        ) : (
          <P muted>Pas de match pour toi cette journée.</P>
        )}
        <P muted style={{ marginBottom: 0 }}>
          {locked ? '🔒 Compo verrouillée (coup d’envoi passé).' : `⏱ Modifiable jusqu’au ${formatDate(l.gameweek.first_kickoff)}`}
        </P>
      </Card>
      {l.inherited && !dirty ? <InfoBox tone="warning">Compo reprise de la journée précédente. Pense à l’enregistrer (et à choisir ta carte) !</InfoBox> : null}
      {l.roster.length < 15 ? <InfoBox tone="warning">Ton effectif n’a que {l.roster.length} joueurs : recrute au mercato pour aligner un XV complet.</InfoBox> : null}

      <Segmented<'terrain' | 'liste'>
        value={view}
        onChange={setView}
        options={[
          { value: 'terrain', label: '🏉 Terrain' },
          { value: 'liste', label: '📋 Liste' },
        ]}
      />
      {!locked ? (
        <Row style={{ marginVertical: spacing.sm }}>
          <Button title="✨ Compo auto" variant="secondary" small onPress={autoFill} />
          <Text style={{ color: colors.muted }}>{filled}/15 titulaires{view === 'terrain' ? ' • touche une tête pour changer' : ''}</Text>
        </Row>
      ) : null}

      {view === 'terrain' ? <RugbyPitch slots={slots} byId={byId} locked={locked} onPick={setPicking} /> : null}

      {view === 'liste' && GROUPS.map((g) => (
        <Card key={g.title} style={{ padding: spacing.sm }}>
          <Text style={{ color: colors.accent, fontWeight: '800', marginBottom: spacing.xs, marginLeft: spacing.xs }}>{g.title}</Text>
          {g.slots.map((slot) => {
            const p = slots[String(slot)] ? byId.get(slots[String(slot)] as number) : undefined;
            return (
              <Pressable key={slot} disabled={locked} onPress={() => setPicking(slot)}>
                <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, paddingHorizontal: spacing.xs, borderTopWidth: 1, borderColor: colors.border }}>
                  <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: slot <= 15 ? colors.accent : colors.cardAlt, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ color: slot <= 15 ? colors.bg : colors.text, fontWeight: '800' }}>{slot}</Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: spacing.md }}>
                    <Text style={{ color: p ? colors.text : colors.faint, fontWeight: '600' }}>{p ? `${p.first_name} ${p.last_name}` : 'Choisir un joueur'}</Text>
                    <Text style={{ color: colors.muted, fontSize: 12 }}>
                      {slot <= 15 ? SLOT_NAMES[slot] : 'Remplaçant'}
                      {p ? ` • ${POSITION_LABELS[p.position]} • ${p.club}` : ''}
                    </Text>
                  </View>
                  {!locked ? <Text style={{ color: colors.faint }}>›</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </Card>
      ))}

      <Card>
        <H2>Carte bonus (1 par journée)</H2>
        <Pressable disabled={locked} onPress={() => { setCard(null); setDirty(true); }}>
          <CardChoice selected={card === null} title="Aucune carte" subtitle="Je garde mes atouts pour plus tard" />
        </Pressable>
        {l.cards.map((c) => (
          <Pressable key={c.id} disabled={locked || (c.remaining === 0 && card !== c.id)} onPress={() => { setCard(c.id); setDirty(true); }}>
            <CardChoice
              selected={card === c.id}
              title={`${CARD_INFO[c.id].emoji} ${c.name}`}
              subtitle={`${c.description} (${c.remaining}/${c.total} restante${c.remaining > 1 ? 's' : ''})`}
              disabled={c.remaining === 0 && card !== c.id}
            />
          </Pressable>
        ))}
        <P muted style={{ fontSize: 12, marginBottom: 0 }}>Révélée au coup d’envoi. Même carte des deux côtés = annulées et rendues.</P>
      </Card>

      <ErrorText>{error}</ErrorText>
      {!locked ? <Button title={dirty || l.inherited ? '💾 Enregistrer ma compo' : 'Compo enregistrée ✓'} onPress={save} loading={saving} variant={dirty || l.inherited ? 'success' : 'secondary'} /> : null}

      <Modal visible={picking !== null} transparent animationType="slide" onRequestClose={() => setPicking(null)}>
        <View style={{ flex: 1, backgroundColor: '#000a', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: colors.card, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, maxHeight: '80%', width: '100%', maxWidth: 760, alignSelf: 'center', padding: spacing.lg }}>
            {picking !== null ? (
              <>
                <H2>
                  N°{picking} — {picking <= 15 ? SLOT_NAMES[picking] : 'Remplaçant'}
                </H2>
                <ScrollView>
                  <Pressable onPress={() => assign(picking, null)}>
                    <Text style={{ color: colors.danger, paddingVertical: 10 }}>Vider ce poste</Text>
                  </Pressable>
                  {eligible(picking).map((p) => {
                    const at = slotOf.get(p.id);
                    return (
                      <Pressable key={p.id} onPress={() => assign(picking, p.id)}>
                        <View style={{ paddingVertical: 10, borderTopWidth: 1, borderColor: colors.border }}>
                          <Text style={{ color: colors.text, fontWeight: '600' }}>
                            {playerName(p)} <Text style={{ color: colors.muted, fontWeight: '400' }}>• {POSITION_LABELS[p.position]} • {p.club}</Text>
                          </Text>
                          {at ? <Text style={{ color: colors.warning, fontSize: 12 }}>Actuellement au n°{at} (sera déplacé)</Text> : null}
                        </View>
                      </Pressable>
                    );
                  })}
                  {eligible(picking).length === 0 ? <P muted>Aucun joueur de ton effectif ne peut jouer à ce poste.</P> : null}
                </ScrollView>
                <Button title="Fermer" variant="secondary" onPress={() => setPicking(null)} style={{ marginTop: spacing.md }} />
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function CardChoice({ selected, title, subtitle, disabled }: { selected: boolean; title: string; subtitle: string; disabled?: boolean }) {
  return (
    <View
      style={{
        borderWidth: 2,
        borderColor: selected ? colors.success : colors.border,
        borderRadius: radius.md,
        padding: spacing.md,
        marginBottom: spacing.sm,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Text style={{ color: colors.text, fontWeight: '700' }}>{title}</Text>
      <Text style={{ color: colors.muted, fontSize: 13 }}>{subtitle}</Text>
    </View>
  );
}
