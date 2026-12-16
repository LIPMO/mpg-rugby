import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, ErrorText, H2, InfoBox, P } from '../../components/ui';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';
import { formatDate } from '../../lib/rules';
import { colors, spacing } from '../../lib/theme';
import type { LeagueDetail } from '../../lib/types';

export function StandingsTab({ detail, reload }: { detail: LeagueDetail; reload: () => void }) {
  const { league, standings, me, nextGameweek, pendingGameweeks } = detail;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function closeGameweek(gw: number) {
    if (!(await confirm(`Calculer la journée ${gw} ?`, 'Les stats réelles doivent avoir été saisies sur le serveur. Tu pourras relancer le calcul si elles sont corrigées.'))) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/leagues/${league.id}/close-gameweek`, { method: 'POST', body: { gameweek: gw } });
      notify('Journée calculée ✅', 'Résultats et classement mis à jour.');
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View>
      {league.status === 'mercato' ? (
        <InfoBox tone="warning">La saison n’a pas commencé : direction le Mercato pour recruter ton effectif !</InfoBox>
      ) : null}
      {league.status === 'season' && nextGameweek ? (
        <InfoBox>
          Prochaine échéance : {nextGameweek.label} — compo à valider avant le {formatDate(nextGameweek.first_kickoff)}.
        </InfoBox>
      ) : null}
      {league.status === 'finished' ? <InfoBox tone="success">🏆 Saison terminée ! Champion : {standings[0]?.team_name}</InfoBox> : null}

      {league.is_owner && pendingGameweeks.length > 0 ? (
        <Card>
          <H2>Journées à calculer</H2>
          <P muted>En tant que président, tu peux lancer le calcul quand les stats de la journée sont saisies.</P>
          {pendingGameweeks.map((gw) => (
            <Button key={gw} title={`Calculer la journée ${gw}`} onPress={() => closeGameweek(gw)} loading={busy} variant="secondary" />
          ))}
          <ErrorText>{error}</ErrorText>
        </Card>
      ) : null}

      <Card style={{ paddingHorizontal: spacing.sm }}>
        <View style={{ flexDirection: 'row', paddingHorizontal: spacing.sm, paddingBottom: spacing.sm, borderBottomWidth: 1, borderColor: colors.border }}>
          <Text style={[cell.rank, cell.head]}>#</Text>
          <Text style={[cell.team, cell.head]}>Équipe</Text>
          <Text style={[cell.num, cell.head]}>J</Text>
          <Text style={[cell.num, cell.head]}>G-N-P</Text>
          <Text style={[cell.num, cell.head]}>Diff</Text>
          <Text style={[cell.num, cell.head]}>Bo</Text>
          <Text style={[cell.pts, cell.head]}>Pts</Text>
        </View>
        {standings.map((s, i) => (
          <View
            key={s.member_id}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingVertical: 10,
              paddingHorizontal: spacing.sm,
              backgroundColor: s.member_id === me.id ? '#0c4a6e55' : 'transparent',
              borderRadius: 8,
            }}
          >
            <Text style={cell.rank}>{i + 1}</Text>
            <View style={cell.team}>
              <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>
                {s.team_name}
              </Text>
              <Text style={{ color: colors.faint, fontSize: 12 }}>{s.username ?? '—'}</Text>
            </View>
            <Text style={cell.num}>{s.played}</Text>
            <Text style={cell.num}>
              {s.won}-{s.drawn}-{s.lost}
            </Text>
            <Text style={cell.num}>{s.points_for - s.points_against > 0 ? '+' : ''}{s.points_for - s.points_against}</Text>
            <Text style={cell.num}>{s.bonus}</Text>
            <Text style={cell.pts}>{s.table_points}</Text>
          </View>
        ))}
      </Card>
      <P muted style={{ fontSize: 12 }}>Victoire 4 • Nul 2 • Bonus offensif (+3 essais d’écart) +1 • Bonus défensif (défaite ≤ 5 pts) +1</P>
    </View>
  );
}

const cell = {
  head: { color: colors.muted, fontWeight: '700' as const, fontSize: 12 },
  rank: { width: 22, color: colors.muted, fontWeight: '700' as const },
  team: { flex: 1, paddingRight: 4 },
  num: { width: 48, color: colors.text, textAlign: 'center' as const, fontSize: 13 },
  pts: { width: 36, color: colors.accent, fontWeight: '800' as const, textAlign: 'center' as const, fontSize: 16 },
};
