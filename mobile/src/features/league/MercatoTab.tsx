import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Modal, Text, View } from 'react-native';
import { Badge, Button, Card, ErrorText, H2, InfoBox, Input, Loading, P, Row, Segmented } from '../../components/ui';
import { BudgetSection } from '../mercato/BudgetSection';
import { Stat } from '../mercato/common';
import { PlayerBrowser } from '../mercato/PlayerBrowser';
import { type TradeDraft, TradeComposer } from '../mercato/TradeComposer';
import { TradesSection } from '../mercato/TradesSection';
import { TransfersSection } from '../mercato/TransfersSection';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';
import { playerName, POSITION_LABELS } from '../../lib/rules';
import { useCountdown } from '../../lib/countdown';
import { alpha, colors, panel, radius, spacing } from '../../lib/theme';
import type { LeagueDetail, MercatoState, Player } from '../../lib/types';
import { useApi } from '../../lib/useApi';
import { plural } from '../../lib/typo';

type Section = 'players' | 'trades' | 'budget' | 'history';

export function MercatoTab({ detail, reload }: { detail: LeagueDetail; reload: () => void }) {
  const leagueId = detail.league.id;
  const mercato = useApi<MercatoState>(`/leagues/${leagueId}/mercato`);
  const [section, setSection] = useState<Section>('players');
  // Incrémenté pour demander aux sous-sections de se recharger.
  const [refreshKey, setRefreshKey] = useState(0);
  const bump = useCallback(() => setRefreshKey((k) => k + 1), []);
  // Recharge en revenant d'une fiche joueur (où l'on a pu enchérir).
  const firstFocus = useRef(true);
  const reloadMercato = mercato.reload;
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) firstFocus.current = false;
      else {
        void reloadMercato();
        bump();
      }
    }, [reloadMercato, bump]),
  );
  const [target, setTarget] = useState<Player | null>(null);
  const [resolving, setResolving] = useState(false);
  const [tradeDraft, setTradeDraft] = useState<TradeDraft | null>(null);

  const m = mercato.data;
  const left = useCountdown(m?.deadline, () => {
    // Le serveur clôt le tour dans la minute.
    setTimeout(() => {
      void reloadMercato();
      bump();
      reload();
    }, 65_000);
  });
  const bidsByPlayer = new Map(m?.myBids.filter((b) => b.status === 'pending').map((b) => [b.player_id, b]) ?? []);

  async function cancelBid(bidId: number) {
    try {
      mercato.setData(await api<MercatoState>(`/leagues/${leagueId}/bids/${bidId}`, { method: 'DELETE' }));
      bump();
    } catch (e) {
      notify('Erreur', (e as Error).message);
    }
  }

  async function resolve() {
    const ok = await confirm(
      `Clôturer le tour ${m?.round} ?`,
      'Toutes les enchères secrètes vont être révélées et les joueurs attribués aux plus offrants. Assure-toi que tout le monde a fini !',
      'Clôturer',
    );
    if (!ok) return;
    setResolving(true);
    try {
      const r = await api<{ bids: number; won: number }>(`/leagues/${leagueId}/mercato/resolve`, { method: 'POST' });
      notify('Tour clôturé 🔨', `${plural(r.won, 'joueur attribué', 'joueurs attribués')} sur ${plural(r.bids, 'enchère')}.`);
      await mercato.reload();
      bump();
      reload();
    } catch (e) {
      notify('Erreur', (e as Error).message);
    } finally {
      setResolving(false);
    }
  }

  if (!m) return mercato.loading ? <Loading /> : <ErrorText>{mercato.error}</ErrorText>;

  return (
    <View>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2 style={{ marginBottom: 0 }}>Tour de mercato n°{m.round}</H2>
          <Badge label={`${m.rosterSize}/${m.maxRoster} joueurs`} />
        </Row>
        <Row style={{ marginTop: spacing.md, justifyContent: 'space-between' }}>
          <Stat label="Budget" value={m.budget} />
          <Stat label="Engagé" value={m.committed} color={colors.warning} />
          <Stat label="Disponible" value={m.available} color={colors.success} />
        </Row>
        {left ? (
          <View accessibilityLabel={`Fin du tour dans ${left}`} style={{ marginTop: spacing.md, borderRadius: radius.md, backgroundColor: alpha(colors.accent, 0.13), paddingVertical: spacing.sm, alignItems: 'center' }}>
            <Text style={{ color: colors.muted, fontSize: 12.5 }}>⏱️ Fin du tour dans</Text>
            <Text style={{ color: colors.amberSoft, fontSize: 24, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{left}</Text>
          </View>
        ) : null}
        <P muted style={{ marginTop: spacing.md, marginBottom: 0 }}>
          Tes enchères sont secrètes. À la clôture du tour, la plus grosse offre remporte le joueur (à égalité : la plus ancienne).
        </P>
      </Card>

      <Segmented<Section>
        value={section}
        onChange={setSection}
        options={[
          { value: 'players', label: '🔎 Joueurs' },
          { value: 'trades', label: '🤝 Échanges' },
          { value: 'budget', label: '💰 Budget' },
          { value: 'history', label: '📜 Historique' },
        ]}
      />
      <View style={{ height: spacing.sm }} />

      {section === 'players' ? (
        <>
          {detail.league.is_owner ? (
            <Card>
              <H2>Président : clôture du tour</H2>
              {m.hours ? <P muted style={{ fontSize: 13 }}>L’horloge s’en charge toute seule. Tu peux quand même clore plus tôt si tout le monde a fini.</P> : null}
              {m.bidders.map((b) => (
                <P key={b.team_name} muted style={{ marginBottom: 2 }}>
                  {b.is_bot ? '🤖 ' : ''}
                  {b.team_name} : {b.is_bot && !b.n ? 'enchérit à la clôture' : `${b.n} enchère${b.n > 1 ? 's' : ''}`}
                </P>
              ))}
              <Button title={`🔨 Clôturer le tour ${m.round}`} onPress={resolve} loading={resolving} style={{ marginTop: spacing.sm }} />
            </Card>
          ) : null}

          {m.myBids.length > 0 ? (
            <Card>
              <H2>Mes enchères du tour</H2>
              {m.myBids.map((b) => (
                <Row key={b.id} style={{ justifyContent: 'space-between', paddingVertical: 6 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontWeight: '600' }}>{playerName(b)}</Text>
                    <Text style={{ color: colors.muted, fontSize: 12 }}>
                      {POSITION_LABELS[b.position]} • {b.club}
                    </Text>
                  </View>
                  <Text style={{ color: colors.gold, fontWeight: '800', width: 50, textAlign: 'right' }}>{b.amount}</Text>
                  {b.status === 'pending' ? <Button title="✕" small variant="secondary" onPress={() => cancelBid(b.id)} /> : null}
                </Row>
              ))}
            </Card>
          ) : null}

          {m.lastRound && m.lastResults.length > 0 ? (
            <Card>
              <H2>Résultats du tour {m.lastRound}</H2>
              {m.lastResults.map((r, i) => (
                <Row key={i} style={{ justifyContent: 'space-between', paddingVertical: 4 }}>
                  <Text style={{ color: colors.text, flex: 1 }} numberOfLines={1}>
                    {r.status === 'won' ? '✅' : '❌'} {playerName(r)} → {r.team_name}
                  </Text>
                  <Text style={{ color: r.status === 'won' ? colors.success : colors.faint, fontWeight: '700' }}>{r.amount}</Text>
                </Row>
              ))}
            </Card>
          ) : null}

          <PlayerBrowser
            leagueId={leagueId}
            myMemberId={detail.me.id}
            refreshKey={refreshKey}
            onBid={(p) => setTarget(p)}
            onProposeTrade={(p) => {
              setSection('trades');
              setTradeDraft({ toMemberId: p.owner_member_id ?? undefined, requestedPlayerIds: [p.id] });
            }}
          />
        </>
      ) : null}

      {section === 'trades' ? (
        <TradesSection
          leagueId={leagueId}
          refreshKey={refreshKey}
          onPropose={() => setTradeDraft({})}
          onChanged={() => {
            void mercato.reload();
            bump();
            reload();
          }}
        />
      ) : null}
      {section === 'budget' ? <BudgetSection leagueId={leagueId} refreshKey={refreshKey} /> : null}
      {section === 'history' ? <TransfersSection leagueId={leagueId} refreshKey={refreshKey} /> : null}

      <BidModal
        player={target}
        leagueId={leagueId}
        available={m.available + (target ? (bidsByPlayer.get(target.id)?.amount ?? 0) : 0)}
        currentBid={target ? bidsByPlayer.get(target.id)?.amount : undefined}
        onClose={() => setTarget(null)}
        onDone={(state) => {
          mercato.setData(state);
          setTarget(null);
          bump();
        }}
      />
      {tradeDraft ? (
        <TradeComposer
          detail={detail}
          draft={tradeDraft}
          onClose={() => setTradeDraft(null)}
          onDone={(t) => {
            setTradeDraft(null);
            if (t.reply) notify(t.status === 'accepted' ? 'Échange conclu 🤝' : `${t.to.team_name} refuse`, `« ${t.reply} »`);
            else notify('Offre envoyée 🤝', 'Ton adversaire a reçu une notification. Croise les doigts !');
            bump();
          }}
        />
      ) : null}
    </View>
  );
}

export function BidModal({
  player,
  leagueId,
  available,
  currentBid,
  onClose,
  onDone,
  showProfileLink = true,
}: {
  player: Player | null;
  leagueId: number;
  available: number;
  currentBid?: number;
  onClose: () => void;
  onDone: (s: MercatoState) => void;
  /** Lien vers la fiche du joueur (absent quand on est déjà sur la fiche). */
  showProfileLink?: boolean;
}) {
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Réinitialise le formulaire quand on change de joueur (ajustement pendant le rendu, sans effet).
  const [shownFor, setShownFor] = useState<{ player: typeof player; currentBid: typeof currentBid } | null>(null);
  if (!shownFor || shownFor.player !== player || shownFor.currentBid !== currentBid) {
    setShownFor({ player, currentBid });
    setAmount(player ? String(currentBid ?? player.price) : '');
    setError(null);
  }

  async function submit() {
    if (!player) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await api<MercatoState>(`/leagues/${leagueId}/bids`, { method: 'POST', body: { playerId: player.id, amount: Number(amount) } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={!!player} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: spacing.lg }}>
        <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center' }}>
          {player ? (
            <Card style={panel()}>
              <H2>
                {player.first_name} {player.last_name}
              </H2>
              <P muted>
                {POSITION_LABELS[player.position]} • {player.club}
              </P>
              <InfoBox>Mise minimale : {player.price} • Disponible : {available}</InfoBox>
              <Input label="Ta mise secrète" value={amount} onChangeText={(t) => setAmount(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" />
              <Row>
                {[0, 5, 10, 20].map((extra) => (
                  <Button key={extra} small variant="secondary" title={extra === 0 ? 'Min' : `+${extra}`} onPress={() => setAmount(String(player.price + extra))} style={{ flex: 1 }} />
                ))}
              </Row>
              <View style={{ height: spacing.md }} />
              <ErrorText>{error}</ErrorText>
              <Button title={currentBid ? 'Modifier mon enchère' : 'Placer l’enchère 🤫'} onPress={submit} loading={busy} />
              {showProfileLink ? (
                <Button
                  title="📊 Voir la fiche du joueur"
                  variant="ghost"
                  onPress={() => {
                    onClose();
                    router.push(`/player/${leagueId}/${player.id}`);
                  }}
                />
              ) : null}
              <Button title="Annuler" variant="ghost" onPress={onClose} />
            </Card>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}
