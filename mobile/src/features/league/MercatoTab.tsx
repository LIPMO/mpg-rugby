import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Badge, Button, Card, Checkbox, ErrorText, H2, InfoBox, Input, Loading, P, Row, Segmented } from '../../components/ui';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';
import { playerName, POSITION_LABELS, POSITIONS } from '../../lib/rules';
import { colors, radius, spacing } from '../../lib/theme';
import type { LeagueDetail, MercatoState, Player, Position } from '../../lib/types';
import { useApi } from '../../lib/useApi';

export function MercatoTab({ detail, reload }: { detail: LeagueDetail; reload: () => void }) {
  const leagueId = detail.league.id;
  const mercato = useApi<MercatoState>(`/leagues/${leagueId}/mercato`);
  // Recharge en revenant d'une fiche joueur (où l'on a pu enchérir).
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) firstFocus.current = false;
      else void mercato.reload();
    }, [mercato.reload]),
  );
  const [position, setPosition] = useState<Position | 'ALL'>('ALL');
  const [search, setSearch] = useState('');
  const [availableOnly, setAvailableOnly] = useState(true);
  const [limit, setLimit] = useState(40);
  const query = useMemo(() => {
    const q = new URLSearchParams();
    if (position !== 'ALL') q.set('position', position);
    if (search.trim().length >= 2) q.set('search', search.trim());
    if (availableOnly) q.set('available', 'true');
    return `/leagues/${leagueId}/players?${q.toString()}`;
  }, [leagueId, position, search, availableOnly]);
  const players = useApi<Player[]>(query);
  const [target, setTarget] = useState<Player | null>(null);
  const [resolving, setResolving] = useState(false);

  useEffect(() => setLimit(40), [query]);

  const m = mercato.data;
  const bidsByPlayer = new Map(m?.myBids.filter((b) => b.status === 'pending').map((b) => [b.player_id, b]) ?? []);

  async function cancelBid(bidId: number) {
    try {
      mercato.setData(await api<MercatoState>(`/leagues/${leagueId}/bids/${bidId}`, { method: 'DELETE' }));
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
      notify('Tour clôturé 🔨', `${r.won} joueur(s) attribué(s) sur ${r.bids} enchère(s).`);
      await Promise.all([mercato.reload(), players.reload()]);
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
        <P muted style={{ marginTop: spacing.md, marginBottom: 0 }}>
          Tes enchères sont secrètes. À la clôture du tour, la plus grosse offre remporte le joueur (à égalité : la plus ancienne).
        </P>
      </Card>

      {detail.league.is_owner ? (
        <Card>
          <H2>Président : clôture du tour</H2>
          {m.bidders.map((b) => (
            <P key={b.team_name} muted style={{ marginBottom: 2 }}>
              {b.team_name} : {b.n} enchère(s) posée(s)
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

      <H2 style={{ marginTop: spacing.sm }}>Joueurs</H2>
      <Segmented<Position | 'ALL'>
        value={position}
        onChange={setPosition}
        options={[{ value: 'ALL', label: 'Tous' }, ...POSITIONS.map((p) => ({ value: p, label: POSITION_LABELS[p] }))]}
      />
      <View style={{ height: spacing.sm }} />
      <Input placeholder="Rechercher un joueur…" value={search} onChangeText={setSearch} />
      <Checkbox checked={availableOnly} onChange={setAvailableOnly}>
        <Text style={{ color: colors.text }}>Seulement les joueurs libres</Text>
      </Checkbox>
      {players.loading && !players.data ? <Loading /> : null}
      <ErrorText>{players.error}</ErrorText>
      {players.data?.slice(0, limit).map((p) => {
        const myBid = bidsByPlayer.get(p.id);
        return (
          <Pressable key={p.id} disabled={!!p.owner_team} onPress={() => setTarget(p)}>
            <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.xs, borderWidth: 1, borderColor: myBid ? colors.gold : colors.border }}>
              <View style={{ width: 44 }}>
                <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 12 }}>{p.position}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '600' }}>
                  {p.first_name} {p.last_name}
                </Text>
                <Text style={{ color: colors.muted, fontSize: 12 }}>
                  {p.club}
                  {p.owner_team ? ` • chez ${p.owner_team}` : ''}
                  {myBid ? ` • ta mise : ${myBid.amount}` : ''}
                </Text>
              </View>
              <Text style={{ color: colors.gold, fontWeight: '800' }}>{p.price}</Text>
            </View>
          </Pressable>
        );
      })}
      {players.data && players.data.length > limit ? <Button title="Voir plus" variant="secondary" onPress={() => setLimit((l) => l + 40)} /> : null}
      {players.data?.length === 0 ? <P muted>Aucun joueur trouvé.</P> : null}

      <BidModal
        player={target}
        leagueId={leagueId}
        available={m.available + (target ? (bidsByPlayer.get(target.id)?.amount ?? 0) : 0)}
        currentBid={target ? bidsByPlayer.get(target.id)?.amount : undefined}
        onClose={() => setTarget(null)}
        onDone={(state) => {
          mercato.setData(state);
          setTarget(null);
        }}
      />
    </View>
  );
}

function Stat({ label, value, color = colors.text }: { label: string; value: number; color?: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text style={{ color, fontSize: 22, fontWeight: '800' }}>{value}</Text>
      <Text style={{ color: colors.muted, fontSize: 12 }}>{label}</Text>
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

  useEffect(() => {
    setAmount(player ? String(currentBid ?? player.price) : '');
    setError(null);
  }, [player, currentBid]);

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
      <View style={{ flex: 1, backgroundColor: '#000a', justifyContent: 'center', padding: spacing.lg }}>
        <View style={{ width: '100%', maxWidth: 480, alignSelf: 'center' }}>
          {player ? (
            <Card>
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
