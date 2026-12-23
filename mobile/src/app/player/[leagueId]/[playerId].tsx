// Fiche d'un joueur du Top 14 vue depuis une ligue : forme, historique, propriétaire, enchère.
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { PlayerAvatar } from '../../../components/PlayerAvatar';
import { Badge, Button, Card, ErrorText, H2, InfoBox, Loading, P, Row, Screen } from '../../../components/ui';
import { BidModal } from '../../../features/league/MercatoTab';
import { POSITION_LABELS, ratingColor } from '../../../lib/rules';
import { colors, radius, spacing } from '../../../lib/theme';
import type { LeagueDetail, MercatoState, PlayerDetail } from '../../../lib/types';
import { useApi } from '../../../lib/useApi';

/** Âge révolu à partir d'une date ISO. */
function age(birth: string): number {
  const b = new Date(birth);
  const n = new Date();
  return n.getFullYear() - b.getFullYear() - (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate()) ? 1 : 0);
}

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
    <Screen refreshing={detail.loading} onRefresh={reload}>
      <Stack.Screen options={{ title: p ? `${p.first_name} ${p.last_name}` : 'Fiche joueur' }} />
      {!d && detail.loading ? <Loading /> : null}
      <ErrorText>{detail.error}</ErrorText>
      {d && p ? (
        <>
          <Card>
            <Row style={{ alignItems: 'center' }}>
              {(
                <View style={{ alignItems: 'center', marginRight: spacing.md, maxWidth: 120 }}>
                  <PlayerAvatar size={96} photo={p.photo} name={`${p.first_name} ${p.last_name}`} club={p.club} borderColor={colors.accent} borderWidth={3}>
                    <View
                      style={{
                        position: 'absolute',
                        right: -6,
                        bottom: -2,
                        paddingHorizontal: 6,
                        height: 22,
                        borderRadius: 11,
                        backgroundColor: colors.cardAlt,
                        borderWidth: 2,
                        borderColor: colors.accent,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ color: colors.accent, fontWeight: '900', fontSize: 11 }}>{p.position}</Text>
                    </View>
                  </PlayerAvatar>
                  {p.photo_credit ? (
                    <Text style={{ color: colors.faint, fontSize: 9, marginTop: 4, textAlign: 'center' }} numberOfLines={3}>
                      {p.photo_credit}
                    </Text>
                  ) : null}
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: 20, fontWeight: '800' }}>
                  {p.first_name} {p.last_name}
                </Text>
                <Text style={{ color: colors.muted }}>
                  {POSITION_LABELS[p.position]} • {p.club}
                </Text>
                {p.nation || p.birth_date ? (
                  <Text style={{ color: colors.faint, fontSize: 12, marginTop: 2 }}>
                    {[p.nation, p.birth_date ? `${age(p.birth_date)} ans` : null, p.caps ? `${p.caps} sélection${p.caps > 1 ? 's' : ''}` : null].filter(Boolean).join(' • ')}
                  </Text>
                ) : null}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: colors.gold, fontSize: 22, fontWeight: '900' }}>{p.price}</Text>
                <Text style={{ color: colors.faint, fontSize: 11 }}>cote</Text>
              </View>
            </Row>
            <View style={{ height: spacing.md }} />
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
            {!d.owner && league.data && !inMercato ? <P muted>Le mercato de cette ligue est fermé.</P> : null}
          </Card>

          <Card>
            <H2>Forme</H2>
            <Row style={{ justifyContent: 'space-between' }}>
              <Stat label="Matchs" value={String(d.summary.matches)} />
              <Stat label="Note moy." value={d.summary.averageRating?.toFixed(1) ?? '—'} color={ratingColor(d.summary.averageRating)} />
              <Stat label="Forme (3 der.)" value={d.summary.form?.toFixed(1) ?? '—'} color={ratingColor(d.summary.form)} />
              <Stat label="Essais" value={String(d.summary.tries)} />
              <Stat label="Pts" value={String(d.summary.points)} />
            </Row>
            {d.estimated ? (
              <Text style={{ color: colors.faint, fontSize: 12, marginTop: spacing.md }}>
                📊 Notes, minutes et actions estimées par le jeu d’après les vrais scores du Top 14.
              </Text>
            ) : null}
          </Card>

          <Card>
            <H2>Historique</H2>
            {d.history.length === 0 ? <P muted>Pas encore de match enregistré pour ce joueur.</P> : null}
            {d.history.map((h) => (
              <View
                key={h.gameweek}
                style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderColor: colors.border }}
              >
                <Text style={{ color: colors.muted, width: 46, fontWeight: '700' }}>J{h.gameweek}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text }}>{h.minutes > 0 ? `${h.minutes}′` : 'N’a pas joué'}</Text>
                  {h.minutes > 0 ? (
                    <Text style={{ color: colors.faint, fontSize: 12 }}>
                      {[h.tries && `${h.tries} essai(s)`, h.conversions && `${h.conversions} transfo`, h.penalties && `${h.penalties} pén.`, h.drop_goals && `${h.drop_goals} drop`]
                        .filter(Boolean)
                        .join(' • ') || '—'}
                    </Text>
                  ) : null}
                </View>
                {h.minutes > 0 ? (
                  <View
                    style={{ backgroundColor: ratingColor(h.rating), borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 3, minWidth: 42, alignItems: 'center' }}
                  >
                    <Text style={{ color: colors.bg, fontWeight: '900' }}>{h.rating.toFixed(1)}</Text>
                  </View>
                ) : (
                  <Badge label="absent" color={colors.faint} />
                )}
              </View>
            ))}
          </Card>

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

function Stat({ label, value, color = colors.text }: { label: string; value: string; color?: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text style={{ color, fontSize: 20, fontWeight: '800' }}>{value}</Text>
      <Text style={{ color: colors.muted, fontSize: 11, textAlign: 'center' }}>{label}</Text>
    </View>
  );
}
