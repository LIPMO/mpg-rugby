import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Button, Card, ErrorText, H2, InfoBox, Loading, P, Row, Segmented } from '../../components/ui';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';
import { CARD_INFO, formatDate, playerName, POSITION_LABELS, SLOT_NAMES, SLOT_POSITIONS } from '../../lib/rules';
import { colors, radius, spacing } from '../../lib/theme';
import type { CardId, LeagueDetail, LineupState, RosterPlayer } from '../../lib/types';
import type { LineupInsights, LineupTemplate, LineupWarning } from '../../lib/types-matchs';
import { useApi } from '../../lib/useApi';
import { HeadToHeadCard } from './HeadToHeadCard';
import { RugbyPitch } from './RugbyPitch';

const MAX_TEMPLATES = 5;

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
  // Mode « échanger » sur le terrain : on touche un joueur puis un autre pour les permuter.
  const [mode, setMode] = useState<'choisir' | 'echanger'>('choisir');
  const [swapSel, setSwapSel] = useState<number | null>(null);
  const [swapHint, setSwapHint] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<LineupWarning[]>([]);
  const gwNumber = lineup.data?.gameweek.number;
  const insights = useApi<LineupInsights>(gwNumber ? `/leagues/${leagueId}/lineup/insights?gameweek=${gwNumber}` : null);
  const templates = useApi<LineupTemplate[]>(detail.league.status === 'mercato' ? null : `/leagues/${leagueId}/lineup/templates`);
  const flagged = useMemo(() => new Set((insights.data?.unavailable ?? []).map((u) => u.id)), [insights.data]);

  // Nouvelle compo reçue du serveur → on réinitialise l'édition (ajustement pendant le rendu, sans effet).
  const [synced, setSynced] = useState<LineupState | null>(null);
  if (lineup.data !== synced) {
    setSynced(lineup.data);
    if (lineup.data) {
      setSlots(lineup.data.slots);
      setCard(lineup.data.card);
      setDirty(false);
      setSwapSel(null);
      setWarnings([]);
    }
  }

  if (detail.league.status === 'mercato') {
    return <InfoBox tone="warning">La compo s’ouvre quand le président lance la saison. En attendant : mercato !</InfoBox>;
  }
  const l = lineup.data;
  if (!l) return lineup.loading ? <Loading /> : <ErrorText>{lineup.error}</ErrorText>;

  const byId = new Map(l.roster.map((p) => [p.id, p]));
  const slotOf = new Map(Object.entries(slots).filter(([, v]) => v).map(([k, v]) => [v as number, Number(k)]));
  const locked = l.locked;

  function changed() {
    setDirty(true);
    setWarnings([]);
  }

  const playerIn = (slot: number) => {
    const id = slots[String(slot)];
    return id ? byId.get(id) : undefined;
  };
  /** Le joueur (ou le vide) peut-il occuper ce numéro ? Banc : tout poste. */
  const fits = (p: RosterPlayer | undefined, slot: number) => !p || slot > 15 || SLOT_POSITIONS[slot].includes(p.position);
  const canSwap = (a: number, b: number) => a !== b && (!!playerIn(a) || !!playerIn(b)) && fits(playerIn(a), b) && fits(playerIn(b), a);
  const swapTargets = swapSel === null ? null : new Set(Array.from({ length: 23 }, (_, i) => i + 1).filter((s) => canSwap(swapSel, s)));

  function tapSwap(slot: number) {
    setSwapHint(null);
    if (swapSel === null) {
      setSwapSel(slot);
      return;
    }
    if (swapSel === slot) {
      setSwapSel(null);
      return;
    }
    if (!canSwap(swapSel, slot)) {
      const a = playerIn(swapSel);
      const b = playerIn(slot);
      const who = !fits(a, slot) ? a : b;
      const where = !fits(a, slot) ? slot : swapSel;
      setSwapHint(who ? `${playerName(who)} (${POSITION_LABELS[who.position]}) ne peut pas jouer n°${where} ${SLOT_NAMES[where] ?? ''}.` : 'Deux postes vides : rien à échanger.');
      return;
    }
    setSlots((prev) => {
      const next = { ...prev };
      const a = prev[String(swapSel)] ?? null;
      next[String(swapSel)] = prev[String(slot)] ?? null;
      next[String(slot)] = a;
      return next;
    });
    setSwapSel(null);
    changed();
  }

  function assign(slot: number, playerId: number | null) {
    setSlots((prev) => {
      const next = { ...prev };
      if (playerId) {
        for (const [k, v] of Object.entries(next)) if (v === playerId) next[k] = null;
      }
      next[String(slot)] = playerId;
      return next;
    });
    changed();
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
    setSwapSel(null);
    changed();
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      // Avertissements (non bloquants) avant d'enregistrer.
      const check = await api<{ warnings: LineupWarning[] }>(`/leagues/${leagueId}/lineup/check`, { method: 'POST', body: { slots } });
      setWarnings(check.warnings);
      if (check.warnings.length) {
        const ok = await confirm(
          'Petit contrôle d’avant-match 🧐',
          check.warnings.map((w) => `• ${w.message}`).join('\n'),
          'Enregistrer quand même',
        );
        if (!ok) return;
      }
      const saved = await api<LineupState>(`/leagues/${leagueId}/lineup`, { method: 'PUT', body: { gameweek: l!.gameweek.number, slots, card } });
      lineup.setData(saved);
      void insights.reload();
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
        {insights.data?.opponent && !locked ? (
          <Text style={{ color: insights.data.opponent.lineupSaved ? colors.success : colors.muted, marginBottom: spacing.sm }}>
            {insights.data.opponent.lineupSaved
              ? `✓ ${insights.data.opponent.team} a enregistré sa compo`
              : `⏳ ${insights.data.opponent.team} n’a pas encore enregistré sa compo`}
          </Text>
        ) : null}
        {locked ? (
          <P muted style={{ marginBottom: 0 }}>🔒 Compo verrouillée (coup d’envoi passé).</P>
        ) : (
          <Countdown lockAt={l.gameweek.first_kickoff} onLocked={() => void lineup.reload()} />
        )}
      </Card>
      {insights.data?.headToHead ? <HeadToHeadCard h2h={insights.data.headToHead} leagueId={leagueId} /> : null}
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
        <Row style={{ marginVertical: spacing.sm, flexWrap: 'wrap' }}>
          <Button title="✨ Compo auto" variant="secondary" small onPress={autoFill} />
          {view === 'terrain' ? (
            <Button
              title={mode === 'echanger' ? '🔁 Échange : activé' : '🔁 Échanger'}
              variant={mode === 'echanger' ? 'primary' : 'secondary'}
              small
              onPress={() => {
                setMode(mode === 'echanger' ? 'choisir' : 'echanger');
                setSwapSel(null);
                setSwapHint(null);
              }}
            />
          ) : null}
          <Text style={{ color: colors.muted, flexShrink: 1 }}>{filled}/15 titulaires</Text>
        </Row>
      ) : null}
      {!locked && view === 'terrain' ? (
        <Text style={{ color: swapHint ? colors.warning : colors.faint, fontSize: 12, marginBottom: spacing.sm }}>
          {swapHint ??
            (mode === 'echanger'
              ? swapSel === null
                ? 'Touche un joueur, puis celui avec qui il échange sa place (en bleu : échanges possibles).'
                : `N°${swapSel} sélectionné : touche sa nouvelle place (ou re-touche-le pour annuler).`
              : 'Touche une tête pour choisir le joueur.')}
        </Text>
      ) : null}

      {view === 'terrain' ? (
        <RugbyPitch
          slots={slots}
          byId={byId}
          locked={locked}
          onPick={mode === 'echanger' ? tapSwap : setPicking}
          selectedSlot={mode === 'echanger' ? swapSel : null}
          targetSlots={mode === 'echanger' ? swapTargets : null}
          flaggedIds={flagged}
        />
      ) : null}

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
                    <Text style={{ color: p ? colors.text : colors.faint, fontWeight: '600' }}>
                      {p ? `${p.first_name} ${p.last_name}` : 'Choisir un joueur'}
                      {p && flagged.has(p.id) ? <Text style={{ color: colors.danger }}> • indisponible</Text> : null}
                    </Text>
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
        <Pressable disabled={locked} onPress={() => { setCard(null); changed(); }}>
          <CardChoice selected={card === null} title="Aucune carte" subtitle="Je garde mes atouts pour plus tard" />
        </Pressable>
        {l.cards.map((c) => (
          <Pressable key={c.id} disabled={locked || (c.remaining === 0 && card !== c.id)} onPress={() => { setCard(c.id); changed(); }}>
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

      {!locked ? <TemplatesCard leagueId={leagueId} templates={templates} slots={slots} onLoad={(t) => {
        setSlots(t.slots);
        setSwapSel(null);
        changed();
        if (t.missing) notify('Modèle chargé', `${t.missing} joueur${t.missing > 1 ? 's ne sont' : ' n’est'} plus dans ton effectif : place${t.missing > 1 ? 's' : ''} laissée${t.missing > 1 ? 's' : ''} vide${t.missing > 1 ? 's' : ''}.`);
      }} /> : null}

      {warnings.length > 0 && !locked ? (
        <View style={{ borderLeftWidth: 4, borderColor: colors.warning, backgroundColor: colors.card, borderRadius: radius.sm, padding: spacing.md, marginBottom: spacing.md }}>
          <Text style={{ color: colors.warning, fontWeight: '800', marginBottom: spacing.xs }}>⚠️ À vérifier</Text>
          {warnings.map((w) => (
            <Text key={w.code} style={{ color: colors.text, fontSize: 13, marginBottom: 2 }}>• {w.message}</Text>
          ))}
        </View>
      ) : null}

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
                    const unav = flagged.has(p.id);
                    return (
                      <Pressable key={p.id} onPress={() => assign(picking, p.id)}>
                        <View style={{ paddingVertical: 10, borderTopWidth: 1, borderColor: colors.border }}>
                          <Text style={{ color: colors.text, fontWeight: '600' }}>
                            {playerName(p)} <Text style={{ color: colors.muted, fontWeight: '400' }}>• {POSITION_LABELS[p.position]} • {p.club}</Text>
                          </Text>
                          {at ? <Text style={{ color: colors.warning, fontSize: 12 }}>Actuellement au n°{at} (sera déplacé)</Text> : null}
                          {unav ? <Text style={{ color: colors.danger, fontSize: 12 }}>⚠️ Marqué indisponible</Text> : null}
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

/** Compte à rebours avant verrouillage (rafraîchi chaque minute), bandeau rouge dans la dernière heure. */
function Countdown({ lockAt, onLocked }: { lockAt: string; onLocked: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const left = new Date(lockAt).getTime() - now;
  const over = left <= 0;
  const fired = useRef(false);
  useEffect(() => {
    if (over && !fired.current) {
      fired.current = true;
      onLocked();
    }
  }, [over, onLocked]);
  if (left <= 0) return <P muted style={{ marginBottom: 0 }}>🔒 Coup d’envoi ! La compo se verrouille…</P>;
  const minutes = Math.ceil(left / 60_000);
  const d = Math.floor(minutes / 1440);
  const h = Math.floor((minutes % 1440) / 60);
  const m = minutes % 60;
  const text = [d ? `${d} j` : '', d || h ? `${h} h` : '', `${m} min`].filter(Boolean).join(' ');
  if (left <= 3600_000) {
    return (
      <View accessibilityRole="alert" style={{ backgroundColor: colors.danger, borderRadius: radius.md, padding: spacing.md, marginTop: spacing.xs }}>
        <Text style={{ color: '#fff', fontWeight: '900' }}>⏰ Plus que {text} avant le verrouillage !</Text>
        <Text style={{ color: '#fee2e2', fontSize: 12 }}>Enregistre ta compo avant le coup d’envoi ({formatDate(lockAt)}).</Text>
      </View>
    );
  }
  return (
    <View>
      <Text style={{ color: colors.text, fontWeight: '700' }}>⏱ Verrouillage dans {text}</Text>
      <Text style={{ color: colors.muted, fontSize: 12 }}>Modifiable jusqu’au {formatDate(lockAt)}</Text>
    </View>
  );
}

/** Modèles de compo : enregistrer la compo actuelle sous un nom, la recharger, la supprimer (5 max). */
function TemplatesCard({
  leagueId,
  templates,
  slots,
  onLoad,
}: {
  leagueId: number;
  templates: { data: LineupTemplate[] | null; setData: (d: LineupTemplate[]) => void };
  slots: Record<string, number | null>;
  onLoad: (t: LineupTemplate) => void;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = templates.data ?? [];
  const full = list.length >= MAX_TEMPLATES && !list.some((t) => t.name === name.trim());

  async function saveTemplate() {
    setBusy(true);
    setError(null);
    try {
      templates.setData(await api<LineupTemplate[]>(`/leagues/${leagueId}/lineup/templates`, { method: 'POST', body: { name: name.trim(), slots } }));
      setName('');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(t: LineupTemplate) {
    if (!(await confirm('Supprimer ce modèle ?', `« ${t.name} » sera supprimé (ta compo actuelle ne change pas).`, 'Supprimer', true))) return;
    try {
      templates.setData(await api<LineupTemplate[]>(`/leagues/${leagueId}/lineup/templates/${t.id}`, { method: 'DELETE' }));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <Card style={{ padding: spacing.md }}>
      <Text style={{ color: colors.accent, fontWeight: '800', marginBottom: spacing.xs }}>
        📁 Mes modèles de compo ({list.length}/{MAX_TEMPLATES})
      </Text>
      {list.length === 0 ? <Text style={{ color: colors.muted, fontSize: 13, marginBottom: spacing.sm }}>Garde tes compos types (« XV de gala », « rotation »…) pour les recharger en un geste.</Text> : null}
      {list.map((t) => {
        const n = Object.values(t.slots).filter(Boolean).length;
        return (
          <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{t.name}</Text>
              <Text style={{ color: colors.faint, fontSize: 11 }}>
                {n} joueur{n > 1 ? 's' : ''}{t.missing ? ` • ${t.missing} parti${t.missing > 1 ? 's' : ''}` : ''}
              </Text>
            </View>
            <Button title="Charger" small variant="secondary" onPress={() => onLoad(t)} />
            <Pressable
              onPress={() => void remove(t)}
              accessibilityRole="button"
              accessibilityLabel={`Supprimer le modèle ${t.name}`}
              hitSlop={8}
              style={{ padding: 6 }}
            >
              <Text style={{ fontSize: 16 }}>🗑️</Text>
            </Pressable>
          </View>
        );
      })}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm, flexWrap: 'wrap' }}>
        <TextInput
          value={name}
          onChangeText={setName}
          maxLength={30}
          placeholder="Nom du modèle"
          placeholderTextColor={colors.faint}
          accessibilityLabel="Nom du modèle de compo"
          style={{ flex: 1, minWidth: 150, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, color: colors.text, paddingHorizontal: spacing.md, paddingVertical: 8, fontSize: 15 }}
        />
        <Button title="💾 Garder cette compo" small onPress={saveTemplate} loading={busy} disabled={!name.trim() || full} />
      </View>
      {full ? <Text style={{ color: colors.warning, fontSize: 12, marginTop: spacing.xs }}>5 modèles maximum : supprimes-en un (ou réutilise un nom pour l’écraser).</Text> : null}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
