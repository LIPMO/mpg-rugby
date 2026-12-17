// Section « Échanges » de l'onglet Mercato : offres reçues, envoyées, et dernières réponses.
import { type ReactNode, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Badge, Button, Card, ErrorText, H2, InfoBox, Loading, P, Row } from '../../components/ui';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';
import { playerName } from '../../lib/rules';
import { colors, radius, spacing } from '../../lib/theme';
import type { Trade, TradePlayer, TradesState, TradeStatus } from '../../lib/types-mercato';
import { useApi } from '../../lib/useApi';
import { formatDay } from './common';

const STATUS: Record<TradeStatus, { label: string; color: string }> = {
  pending: { label: 'en attente', color: colors.warning },
  accepted: { label: 'accepté ✅', color: colors.success },
  refused: { label: 'refusé', color: colors.danger },
  cancelled: { label: 'annulé', color: colors.faint },
  expired: { label: 'caduc', color: colors.faint },
};

export function TradesSection({ leagueId, refreshKey, onPropose, onChanged }: { leagueId: number; refreshKey: number; onPropose: () => void; onChanged: () => void }) {
  const trades = useApi<TradesState>(`/leagues/${leagueId}/trades`);
  const [busy, setBusy] = useState<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const reload = trades.reload;
  useEffect(() => {
    if (refreshKey > 0) void reload();
  }, [refreshKey, reload]);

  async function act(t: Trade, action: 'accept' | 'refuse' | 'cancel') {
    if (action === 'accept') {
      const ok = await confirm('Accepter cet échange ?', 'Les joueurs et l’argent changent de camp tout de suite, et les joueurs partants sont retirés de tes compos à venir.', 'Topé là ! 🤝');
      if (!ok) return;
    }
    setBusy(t.id);
    try {
      await api(`/leagues/${leagueId}/trades/${t.id}/${action}`, { method: 'POST' });
      if (action === 'accept') notify('Échange conclu 🤝', 'Le Comptoir est déjà au courant !');
      await trades.reload();
      onChanged();
    } catch (e) {
      notify('Échange impossible', (e as Error).message);
      void trades.reload();
    } finally {
      setBusy(null);
    }
  }

  const d = trades.data;
  return (
    <View>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2 style={{ marginBottom: 0 }}>🤝 Échanges</H2>
          <Button title="Proposer" small onPress={onPropose} />
        </Row>
        <P muted style={{ marginTop: spacing.sm, marginBottom: 0 }}>
          Joueurs contre joueurs, avec un petit billet pour équilibrer si besoin. Possible pendant le mercato et la saison, sauf pendant une journée en cours.
        </P>
        {d?.locked ? (
          <View style={{ marginTop: spacing.sm }}>
            <InfoBox tone="warning">⏳ Une journée est en cours : les échanges pourront être acceptés une fois qu’elle sera calculée.</InfoBox>
          </View>
        ) : null}
      </Card>
      {!d && trades.loading ? <Loading /> : null}
      <ErrorText>{trades.error}</ErrorText>
      {d ? (
        <>
          <H2>Offres reçues {d.received.length ? `(${d.received.length})` : ''}</H2>
          {d.received.length === 0 ? <P muted>Aucune offre pour l’instant.</P> : null}
          {d.received.map((t) => (
            <TradeCard key={t.id} t={t}>
              <Row style={{ marginTop: spacing.sm }}>
                <Button title="Accepter" variant="success" small onPress={() => act(t, 'accept')} loading={busy === t.id} disabled={!!t.problem || d.locked} style={{ flex: 1 }} />
                <Button title="Refuser" variant="secondary" small onPress={() => act(t, 'refuse')} disabled={busy === t.id} style={{ flex: 1 }} />
              </Row>
            </TradeCard>
          ))}

          <H2 style={{ marginTop: spacing.md }}>Offres envoyées {d.sent.length ? `(${d.sent.length})` : ''}</H2>
          {d.sent.length === 0 ? <P muted>Tu n’as aucune offre en attente.</P> : null}
          {d.sent.map((t) => (
            <TradeCard key={t.id} t={t}>
              <Button title="Annuler l’offre" variant="ghost" small onPress={() => act(t, 'cancel')} loading={busy === t.id} />
            </TradeCard>
          ))}

          {d.history.length > 0 ? (
            <>
              <Button
                title={showHistory ? 'Masquer les anciennes offres' : `Voir les anciennes offres (${d.history.length})`}
                variant="ghost"
                onPress={() => setShowHistory((s) => !s)}
              />
              {showHistory ? d.history.map((t) => <TradeCard key={t.id} t={t} />) : null}
            </>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function TradeCard({ t, children }: { t: Trade; children?: ReactNode }) {
  const st = STATUS[t.status];
  // Vu par moi : ce que je donne / ce que je reçois.
  const give = t.mine ? t.offered : t.requested;
  const get = t.mine ? t.requested : t.offered;
  const cashOut = t.mine ? t.cash : -t.cash;
  const other = t.mine ? t.to.team_name : t.from.team_name;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: colors.text, fontWeight: '700', flex: 1 }} numberOfLines={1}>
          {t.mine ? `Toi → ${other}` : `${other} → toi`}
        </Text>
        <Badge label={st.label} color={st.color} />
      </Row>
      <Text style={{ color: colors.faint, fontSize: 11, marginBottom: spacing.sm }}>
        {formatDay(t.created_at)}
        {t.resolved_at ? ` • réponse le ${formatDay(t.resolved_at)}` : ''}
      </Text>
      <Row style={{ alignItems: 'flex-start' }}>
        <Side title="Tu donnes" players={give} cash={cashOut > 0 ? cashOut : 0} color={colors.danger} />
        <Text style={{ color: colors.muted, fontSize: 18, marginTop: 18 }}>⇄</Text>
        <Side title="Tu reçois" players={get} cash={cashOut < 0 ? -cashOut : 0} color={colors.success} />
      </Row>
      {t.message ? <P muted style={{ marginTop: spacing.sm, marginBottom: 0, fontStyle: 'italic' }}>« {t.message} »</P> : null}
      {t.problem ? (
        <View style={{ marginTop: spacing.sm }}>
          <InfoBox tone="warning">⚠️ {t.problem}</InfoBox>
        </View>
      ) : null}
      {children}
    </Card>
  );
}

function Side({ title, players, cash, color }: { title: string; players: TradePlayer[]; cash: number; color: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.cardAlt, borderRadius: radius.sm, padding: spacing.sm }}>
      <Text style={{ color, fontSize: 12, fontWeight: '700', marginBottom: 4 }}>{title}</Text>
      {players.map((p) => (
        <Text key={p.player_id} style={{ color: colors.text, fontSize: 13 }} numberOfLines={1}>
          <Text style={{ color: colors.accent, fontWeight: '700' }}>{p.position}</Text> {playerName(p)}
        </Text>
      ))}
      {cash > 0 ? <Text style={{ color: colors.gold, fontWeight: '800', fontSize: 13 }}>💰 {cash}</Text> : null}
      {players.length === 0 && cash === 0 ? <Text style={{ color: colors.faint, fontSize: 13 }}>rien</Text> : null}
    </View>
  );
}
