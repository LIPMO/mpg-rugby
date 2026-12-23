// Fiche d'un joueur du Top 14 vue depuis une ligue : forme, historique, propriétaire, enchère.
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Button, ErrorText, InfoBox, Loading, P, Screen } from '../../../components/ui';
import { BidModal } from '../../../features/league/MercatoTab';
import { PlayerSheet } from '../../../features/top14/PlayerSheet';
import type { LeagueDetail, MercatoState, PlayerDetail } from '../../../lib/types';
import { useApi } from '../../../lib/useApi';

export default function PlayerScreen() {
  const { leagueId, playerId } = useLocalSearchParams<{ leagueId: string; playerId: string }>();
  const detail = useApi<PlayerDetail>(`/leagues/${leagueId}/players/${playerId}`);
  const league = useApi<LeagueDetail>(`/leagues/${leagueId}`);
  const inMercato = league.data?.league.status === 'mercato';
  const mercato = useApi<MercatoState>(inMercato ? `/leagues/${leagueId}/mercato` : null);
  const [bidding, setBidding] = useState(false);

  const d = detail.data;
  const p = d?.player;
  const reload = () => {
    void detail.reload();
    void league.reload();
    void mercato.reload();
  };

  return (
    <Screen refreshing={detail.loading && !!d} onRefresh={reload}>
      <Stack.Screen options={{ title: p ? `${p.first_name} ${p.last_name}` : 'Fiche joueur' }} />
      {!d && detail.loading ? <Loading /> : null}
      <ErrorText>{detail.error}</ErrorText>
      {d && p ? (
        <>
          <PlayerSheet detail={d}>
            {d.owner ? (
              d.owner.mine ? (
                <InfoBox tone="success">✅ Dans ton effectif (acheté {d.owner.paid})</InfoBox>
              ) : (
                <InfoBox>🔒 Chez {d.owner.team_name} (acheté {d.owner.paid})</InfoBox>
              )
            ) : (
              <InfoBox tone="warning">🟢 Joueur libre{d.myBid ? ` • ta mise secrète : ${d.myBid.amount}` : ''}</InfoBox>
            )}
            {!d.owner && inMercato && mercato.data ? (
              <Button title={d.myBid ? 'Modifier mon enchère 🤫' : 'Enchérir 🤫'} onPress={() => setBidding(true)} />
            ) : null}
            {!d.owner && league.data && !inMercato ? <P muted style={{ marginBottom: 0 }}>Le mercato de cette ligue est fermé.</P> : null}
          </PlayerSheet>
          <BidModal
            player={bidding ? p : null}
            leagueId={Number(leagueId)}
            available={(mercato.data?.available ?? 0) + (d.myBid?.amount ?? 0)}
            currentBid={d.myBid?.amount}
            showProfileLink={false}
            onClose={() => setBidding(false)}
            onDone={(s) => {
              mercato.setData(s);
              setBidding(false);
              void detail.reload();
            }}
          />
        </>
      ) : null}
    </Screen>
  );
}
