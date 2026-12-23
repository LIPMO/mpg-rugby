import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Button, Card, ErrorText, H2, InfoBox, Loading, P, Segmented } from '../../components/ui';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';
import { CARD_INFO, formatDate } from '../../lib/rules';
import { colors, radius, spacing } from '../../lib/theme';
import type { CardId, LeagueDetail, LineupState } from '../../lib/types';
import type { LineupInsights, LineupTemplate, LineupWarning } from '../../lib/types-matchs';
import { useApi } from '../../lib/useApi';
import { HeadToHeadCard } from './HeadToHeadCard';
import { SquadBoard } from './SquadBoard';

const MAX_TEMPLATES = 5;

export function LineupTab({ detail }: { detail: LeagueDetail }) {
  const leagueId = detail.league.id;
  const { gw } = useLocalSearchParams<{ gw?: string }>();
  const [gameweek, setGameweek] = useState<number | null>(Number(gw) || null);
  const lineup = useApi<LineupState>(detail.league.status === 'mercato' ? null : `/leagues/${leagueId}/lineup${gameweek ? `?gameweek=${gameweek}` : ''}`);
  const [slots, setSlots] = useState<Record<string, number | null>>({});
  const [card, setCard] = useState<CardId | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [autoBusy, setAutoBusy] = useState(false);
  const [warnings, setWarnings] = useState<LineupWarning[]>([]);
  const gwNumber = lineup.data?.gameweek.number;
  const insights = useApi<LineupInsights>(gwNumber ? `/leagues/${leagueId}/lineup/insights?gameweek=${gwNumber}` : null);
  const templates = useApi<LineupTemplate[]>(detail.league.status === 'mercato' ? null : `/leagues/${leagueId}/lineup/templates`);
  const flagged = useMemo(
    () => new Set([...(insights.data?.unavailable ?? []).map((u) => u.id), ...(lineup.data?.roster ?? []).filter((p) => p.unavailable).map((p) => p.id)]),
    [insights.data, lineup.data],
  );

  // Nouvelle compo reçue du serveur → on réinitialise l'édition (ajustement pendant le rendu, sans effet).
  const [synced, setSynced] = useState<LineupState | null>(null);
  if (lineup.data !== synced) {
    setSynced(lineup.data);
    if (lineup.data) {
      setSlots(lineup.data.slots);
      setCard(lineup.data.card);
      setDirty(false);
      setWarnings([]);
    }
  }

  if (detail.league.status === 'mercato') {
    return <InfoBox tone="warning">La compo s’ouvre quand le président lance la saison. En attendant : mercato !</InfoBox>;
  }
  const l = lineup.data;
  if (!l) return lineup.loading ? <Loading /> : <ErrorText>{lineup.error}</ErrorText>;

  const locked = l.locked;
  const todo = dirty || l.inherited || !!l.suggested;

  function changed() {
    setDirty(true);
    setWarnings([]);
  }

  /** Meilleure compo d'après le serveur : forme, temps de jeu, indisponibles écartés. */
  async function autoFill() {
    setAutoBusy(true);
    setError(null);
    try {
      const s = await api<{ slots: Record<string, number | null> }>(`/leagues/${leagueId}/lineup/suggestion?gameweek=${l!.gameweek.number}`);
      setSlots(s.slots);
      changed();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setAutoBusy(false);
    }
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
        <Pressable accessibilityRole="button" onPress={() => router.push(`/top14?round=${l.gameweek.number}`)} style={{ marginTop: spacing.sm }}>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>🏉 Voir les vrais matchs de la journée ›</Text>
        </Pressable>
      </Card>
      {insights.data?.headToHead ? <HeadToHeadCard h2h={insights.data.headToHead} leagueId={leagueId} /> : null}
      {l.inherited && !dirty ? <InfoBox tone="warning">Compo reprise de la journée précédente. Vérifie-la, choisis ta carte et enregistre !</InfoBox> : null}
      {l.suggested && !dirty && l.roster.length ? <InfoBox>✨ On t’a préparé une compo avec tes joueurs les plus en forme. Ajuste-la, choisis ta carte, puis enregistre.</InfoBox> : null}
      {l.roster.length < 15 ? <InfoBox tone="warning">Ton effectif n’a que {l.roster.length} joueurs : recrute au mercato pour aligner un XV complet.</InfoBox> : null}

      <SquadBoard
        roster={l.roster}
        slots={slots}
        locked={locked}
        flagged={flagged}
        onAuto={autoFill}
        autoBusy={autoBusy}
        onChange={(next) => {
          setSlots(next);
          changed();
        }}
      />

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
      {!locked ? <Button title={todo ? '💾 Enregistrer ma compo' : 'Compo enregistrée ✓'} onPress={save} loading={saving} variant={todo ? 'success' : 'secondary'} /> : null}

      {!locked ? (
        <P muted style={{ fontSize: 12.5, marginTop: spacing.sm }}>
          Un oubli ? Au coup d’envoi, le jeu reprend ta dernière compo et comble les trous avec les joueurs les plus en forme.
        </P>
      ) : null}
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
        <Text style={{ color: '#ffd9d4', fontSize: 12 }}>Enregistre ta compo avant le coup d’envoi ({formatDate(lockAt)}).</Text>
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
          style={{ flex: 1, minWidth: 150, backgroundColor: colors.field, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, color: colors.text, paddingHorizontal: spacing.md, paddingVertical: 8, fontSize: 15 }}
        />
        <Button title="💾 Garder cette compo" small onPress={saveTemplate} loading={busy} disabled={!name.trim() || full} />
      </View>
      {full ? <Text style={{ color: colors.warning, fontSize: 12, marginTop: spacing.xs }}>5 modèles maximum : supprimes-en un (ou réutilise un nom pour l’écraser).</Text> : null}
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
