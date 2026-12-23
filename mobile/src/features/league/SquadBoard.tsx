// Composer son XV : terrain ou liste, choix d'un joueur par poste, échange de deux places. Sert aux ligues et aux duels.
import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { PlayerAvatar } from '../../components/PlayerAvatar';
import { Button, Card, P, Row, Segmented } from '../../components/ui';
import { clubShort } from '../../lib/clubs';
import { dec, playerName, POSITION_LABELS, ratingColor, SLOT_NAMES, SLOT_POSITIONS } from '../../lib/rules';
import { alpha, colors, fonts, fs, panel, radius, spacing, useDisplaySettings } from '../../lib/theme';
import type { RosterPlayer } from '../../lib/types';
import { RugbyPitch } from './RugbyPitch';

const GROUPS = [
  { title: 'Avants', slots: [1, 2, 3, 4, 5, 6, 7, 8] },
  { title: 'Trois-quarts', slots: [9, 10, 11, 12, 13, 14, 15] },
  { title: 'Banc (remplaçants)', slots: [16, 17, 18, 19, 20, 21, 22, 23] },
];


/** Ce qu'on peut attendre d'un joueur : sa forme, pondérée par son temps de jeu récent. */
export function expectation(p: RosterPlayer) {
  const base = 4.5 + Math.min(p.price ?? p.base_price ?? 0, 50) / 25;
  if (p.unavailable) return -1;
  if (!p.rounds) return base;
  const share = (p.played ?? 0) / p.rounds;
  return (p.form ?? base) * share + 3 * (1 - share);
}

/** « 6,8 · vs UBB » : la forme et le vrai adversaire du week-end. */
export function shortForm(p: RosterPlayer) {
  const opp = p.match ? `${p.match.home ? 'vs' : 'à'} ${clubShort(p.match.opponent)}` : null;
  const form = p.form != null ? dec(p.form) : null;
  return [form, opp].filter(Boolean).join(' · ') || p.club;
}

export function SquadBoard({
  roster,
  slots,
  onChange,
  locked = false,
  flagged,
  onAuto,
  autoBusy,
}: {
  roster: RosterPlayer[];
  slots: Record<string, number | null>;
  onChange: (slots: Record<string, number | null>) => void;
  locked?: boolean;
  flagged?: Set<number>;
  onAuto?: () => void;
  autoBusy?: boolean;
}) {
  useDisplaySettings();
  const [view, setView] = useState<'terrain' | 'liste'>('terrain');
  const [picking, setPicking] = useState<number | null>(null);
  // Mode « échanger » : on touche un joueur puis un autre pour les permuter.
  const [swapping, setSwapping] = useState(false);
  const [sel, setSel] = useState<number | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  const byId = useMemo(() => new Map(roster.map((p) => [p.id, p])), [roster]);
  const slotOf = new Map(Object.entries(slots).filter(([, v]) => v).map(([k, v]) => [v as number, Number(k)]));
  const filled = Object.entries(slots).filter(([k, v]) => v && Number(k) <= 15).length;
  const at = (slot: number) => {
    const id = slots[String(slot)];
    return id ? byId.get(id) : undefined;
  };
  /** Le joueur (ou le vide) peut-il occuper ce numéro ? Banc : tout poste. */
  const fits = (p: RosterPlayer | undefined, slot: number) => !p || slot > 15 || SLOT_POSITIONS[slot].includes(p.position);
  const canSwap = (a: number, b: number) => a !== b && (!!at(a) || !!at(b)) && fits(at(a), b) && fits(at(b), a);
  const targets = !swapping || sel === null ? null : new Set(Array.from({ length: 23 }, (_, i) => i + 1).filter((s) => canSwap(sel, s)));

  function tapSwap(slot: number) {
    setHint(null);
    if (sel === null) return setSel(slot);
    if (sel === slot) return setSel(null);
    if (!canSwap(sel, slot)) {
      const wrong = !fits(at(sel), slot) ? { p: at(sel), slot } : { p: at(slot), slot: sel };
      setHint(wrong.p ? `${playerName(wrong.p)} (${POSITION_LABELS[wrong.p.position]}) ne peut pas jouer n°${wrong.slot} ${SLOT_NAMES[wrong.slot] ?? ''}.` : 'Deux postes vides : rien à échanger.');
      return;
    }
    onChange({ ...slots, [String(sel)]: slots[String(slot)] ?? null, [String(slot)]: slots[String(sel)] ?? null });
    setSel(null);
  }

  function assign(slot: number, playerId: number | null) {
    const next = { ...slots };
    if (playerId) for (const [k, v] of Object.entries(next)) if (v === playerId) next[k] = null;
    next[String(slot)] = playerId;
    onChange(next);
    setPicking(null);
  }

  return (
    <View>
      <Segmented<'terrain' | 'liste'>
        value={view}
        onChange={setView}
        options={[
          { value: 'terrain', label: '🏉 Terrain' },
          { value: 'liste', label: '📋 Liste' },
        ]}
      />
      {!locked ? (
        <>
          <Row style={{ marginTop: spacing.sm, flexWrap: 'wrap' }}>
            {onAuto ? (
              <Button
                title="✨ Compo auto"
                variant="secondary"
                small
                loading={autoBusy}
                onPress={() => {
                  setSel(null);
                  onAuto();
                }}
              />
            ) : null}
            {view === 'terrain' ? (
              <Button
                title={swapping ? '🔁 Échange : activé' : '🔁 Échanger'}
                variant={swapping ? 'primary' : 'secondary'}
                small
                onPress={() => {
                  setSwapping(!swapping);
                  setSel(null);
                  setHint(null);
                }}
              />
            ) : null}
            <Text style={{ color: filled === 15 ? colors.success : colors.muted, flexShrink: 1, fontWeight: '700' }}>{filled}/15 titulaires</Text>
          </Row>
          {view === 'terrain' ? (
            <Text style={{ color: hint ? colors.warning : colors.muted, fontSize: fs(12.5), marginVertical: spacing.sm }}>
              {hint ??
                (!swapping
                  ? 'Touche une tête pour choisir le joueur.'
                  : sel === null
                    ? 'Touche un joueur, puis celui avec qui il échange sa place.'
                    : `N°${sel} sélectionné : touche sa nouvelle place (les places possibles sont en couleur).`)}
            </Text>
          ) : null}
        </>
      ) : null}
      {view === 'terrain' ? (
        <View style={{ marginBottom: spacing.md, marginTop: locked ? spacing.sm : 0 }}>
          <RugbyPitch slots={slots} byId={byId} locked={locked} onPick={swapping ? tapSwap : setPicking} selectedSlot={swapping ? sel : null} targetSlots={targets} flaggedIds={flagged} detail={shortForm} />
        </View>
      ) : (
        <View style={{ marginTop: spacing.sm }}>
          {GROUPS.map((g) => (
            <Card key={g.title} style={{ padding: spacing.sm }}>
              <Text style={{ color: colors.accent, fontWeight: '800', marginVertical: spacing.xs, marginLeft: spacing.xs }}>{g.title}</Text>
              {g.slots.map((slot) => {
                const p = at(slot);
                return (
                  <Pressable
                    key={slot}
                    disabled={locked}
                    accessibilityRole="button"
                    accessibilityLabel={`N°${slot} ${SLOT_NAMES[slot] ?? 'Remplaçant'} : ${p ? `${p.first_name} ${p.last_name}` : 'choisir un joueur'}`}
                    onPress={() => setPicking(slot)}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 7, paddingHorizontal: spacing.xs, borderTopWidth: 1, borderColor: colors.border, opacity: pressed ? 0.7 : 1 })}
                  >
                    <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: slot <= 15 ? colors.accent : 'rgba(255,240,220,0.14)', alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: slot <= 15 ? colors.onAccent : colors.text, fontWeight: '800', fontSize: 13 }}>{slot}</Text>
                    </View>
                    <PlayerInfo p={p} empty={slot <= 15 ? SLOT_NAMES[slot] : 'Remplaçant'} flagged={!!p && !!flagged?.has(p.id)} />
                    {!locked ? <Text style={{ color: colors.faint, fontSize: 18 }}>›</Text> : null}
                  </Pressable>
                );
              })}
            </Card>
          ))}
        </View>
      )}
      <PlayerPicker slot={picking} roster={roster} current={picking ? (slots[String(picking)] ?? null) : null} slotOf={slotOf} flagged={flagged} onPick={(id) => assign(picking!, id)} onClose={() => setPicking(null)} />
    </View>
  );
}

/** Une ligne joueur : tête, nom, poste et club, forme et vrai adversaire. */
function PlayerInfo({ p, empty, flagged, extra }: { p?: RosterPlayer; empty: string; flagged?: boolean; extra?: string }) {
  if (!p) {
    return (
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.faint, fontWeight: '600', fontSize: fs(14) }}>Choisir un joueur</Text>
        <Text style={{ color: colors.faint, fontSize: fs(12) }}>{empty}</Text>
      </View>
    );
  }
  return (
    <>
      <PlayerAvatar size={38} photo={p.photo} name={`${p.first_name} ${p.last_name}`} club={p.club} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: fs(14.5) }}>
          {p.first_name} {p.last_name}
        </Text>
        <Text numberOfLines={1} style={{ color: colors.muted, fontSize: fs(12) }}>
          {POSITION_LABELS[p.position]} · {p.club}
          {p.match ? ` · ${p.match.home ? 'vs' : 'à'} ${p.match.opponent}` : ''}
        </Text>
        {flagged ? <Text style={{ color: colors.danger, fontSize: fs(12), fontWeight: '700' }}>🚑 Indisponible</Text> : null}
        {extra ? <Text style={{ color: colors.warning, fontSize: fs(12) }}>{extra}</Text> : null}
      </View>
      <View style={{ alignItems: 'flex-end', minWidth: 46 }}>
        {p.form != null ? (
          <View style={{ backgroundColor: alpha(ratingColor(p.form), 0.2), borderRadius: 9, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text style={{ color: ratingColor(p.form), fontWeight: '900', fontSize: fs(14) }}>{dec(p.form)}</Text>
          </View>
        ) : (
          <Text style={{ color: colors.faint, fontWeight: '800' }}>–</Text>
        )}
        {p.rounds ? <Text style={{ color: colors.faint, fontSize: fs(11), marginTop: 2 }}>{p.played ?? 0}/{p.rounds} joués</Text> : null}
      </View>
    </>
  );
}

function PlayerPicker({
  slot,
  roster,
  current,
  slotOf,
  flagged,
  onPick,
  onClose,
}: {
  slot: number | null;
  roster: RosterPlayer[];
  current: number | null;
  slotOf: Map<number, number>;
  flagged?: Set<number>;
  onPick: (id: number | null) => void;
  onClose: () => void;
}) {
  const { reduceMotion } = useDisplaySettings();
  const list = slot === null ? [] : roster.filter((p) => slot > 15 || SLOT_POSITIONS[slot].includes(p.position)).sort((a, b) => expectation(b) - expectation(a));
  return (
    <Modal visible={slot !== null} transparent animationType={reduceMotion ? 'none' : 'slide'} onRequestClose={onClose}>
      <Pressable accessibilityLabel="Fermer" onPress={onClose} style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' }}>
        <Pressable
          onPress={() => undefined}
          style={{ ...panel(), borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, maxHeight: '82%', width: '100%', maxWidth: 760, alignSelf: 'center', padding: spacing.lg }}
        >
          {slot !== null ? (
            <>
              <Text style={{ color: colors.text, fontSize: fs(19), fontWeight: '800', fontFamily: fonts.family }}>
                N°{slot} · {slot <= 15 ? SLOT_NAMES[slot] : 'Remplaçant'}
              </Text>
              <Text style={{ color: colors.muted, fontSize: fs(12.5), marginTop: 2, marginBottom: spacing.sm }}>
                {slot <= 15 ? `Postes acceptés : ${SLOT_POSITIONS[slot].map((x) => POSITION_LABELS[x].toLowerCase()).join(', ')}.` : 'Tout poste. Il entre si un titulaire de sa ligne ne joue pas ou rate son match.'} Les plus en forme d’abord.
              </Text>
              <ScrollView>
                {list.map((p) => {
                  const other = slotOf.get(p.id);
                  const on = p.id === current;
                  return (
                    <Pressable
                      key={p.id}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={`${p.first_name} ${p.last_name}, ${POSITION_LABELS[p.position]}, ${p.club}`}
                      onPress={() => onPick(p.id)}
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: spacing.md,
                        paddingVertical: 9,
                        paddingHorizontal: spacing.sm,
                        borderTopWidth: 1,
                        borderColor: colors.border,
                        borderRadius: on ? radius.sm : 0,
                        backgroundColor: on ? alpha(colors.success, 0.12) : 'transparent',
                        opacity: pressed ? 0.7 : 1,
                      })}
                    >
                      <PlayerInfo p={p} empty="" flagged={!!flagged?.has(p.id) || !!p.unavailable} extra={other && !on ? `Actuellement n°${other} : il sera déplacé` : undefined} />
                    </Pressable>
                  );
                })}
                {!list.length ? <P muted>Aucun joueur de ton effectif ne peut jouer à ce poste.</P> : null}
              </ScrollView>
              <Row style={{ marginTop: spacing.md }}>
                {current ? <Button title="Vider ce poste" variant="danger" small onPress={() => onPick(null)} /> : null}
                <Button title="Fermer" variant="secondary" small onPress={onClose} style={{ flex: 1 }} />
              </Row>
            </>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
