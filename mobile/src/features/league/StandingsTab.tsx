import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { TeamBadge, useTeamIdentities } from '../../components/TeamBadge';
import { Button, Card, ErrorText, H2, InfoBox, P } from '../../components/ui';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';
import { formatDate } from '../../lib/rules';
import { colors, spacing } from '../../lib/theme';
import type { LeagueDetail } from '../../lib/types';
import { NewSeasonButton } from '../stats/NewSeasonButton';
import { ShareStandingsButton } from '../stats/ShareStandingsButton';

export function StandingsTab({ detail, reload }: { detail: LeagueDetail; reload: () => void }) {
  const { league, standings, me, nextGameweek, pendingGameweeks } = detail;
  const identities = useTeamIdentities(league.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function closeGameweek(gw: number) {
    if (!(await confirm(`Calculer la journée ${gw} ?`, 'Tous les matchs du Top 14 de cette journée doivent être terminés. Sinon, le calcul se fait tout seul 3 h après le dernier.'))) return;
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
      {league.status === 'finished' && league.is_owner ? <NewSeasonButton leagueId={league.id} onDone={reload} /> : null}

      {league.is_owner && pendingGameweeks.length > 0 ? (
        <Card>
          <H2>Journées à calculer</H2>
          <P muted>Le calcul se fait tout seul 3 h après le dernier match du Top 14. En tant que président, tu peux le lancer plus tôt, dès que tous les matchs sont terminés.</P>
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
          <Text style={[cell.wide, cell.head]}>G-N-P</Text>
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
              backgroundColor: s.member_id === me.id ? 'rgba(245,165,36,0.12)' : 'transparent',
              borderRadius: 8,
            }}
          >
            <Text style={cell.rank}>{i + 1}</Text>
            <Pressable
              style={[cell.team, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}
              onPress={() => router.push(`/manager/${league.id}/${s.member_id}`)}
              accessibilityRole="button"
              accessibilityLabel={`Profil de ${s.team_name}`}
            >
              <TeamBadge team={identities.byMember.get(s.member_id) ?? s} size={24} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={2}>
                  {s.team_name}
                </Text>
                <Text style={{ color: colors.faint, fontSize: 12 }} numberOfLines={1}>{s.is_bot ? '🤖 bot' : (s.username ?? 'compte supprimé')} · {s.played} J</Text>
              </View>
            </Pressable>
            <Text style={cell.wide}>
              {s.won}-{s.drawn}-{s.lost}
            </Text>
            <Text style={cell.num}>{s.points_for - s.points_against > 0 ? '+' : ''}{s.points_for - s.points_against}</Text>
            <Text style={cell.num}>{s.bonus}</Text>
            <Text style={cell.pts}>{s.table_points}</Text>
          </View>
        ))}
      </Card>
      <P muted style={{ fontSize: 12 }}>Victoire 4 • Nul 2 • Bonus offensif (+3 essais d’écart) +1 • Bonus défensif (défaite ≤ 5 pts) +1</P>
      {league.status !== 'mercato' ? <ShareStandingsButton leagueId={league.id} leagueName={league.name} /> : null}
      {league.status !== 'mercato' ? <P muted style={{ fontSize: 12 }}>📊 Équipe type, records, courbes et palmarès : direction l’onglet Stats !</P> : null}
    </View>
  );
}

const cell = {
  head: { color: colors.muted, fontWeight: '700' as const, fontSize: 12 },
  rank: { width: 18, color: colors.muted, fontWeight: '700' as const },
  team: { flex: 1, paddingRight: 4 },
  num: { width: 34, color: colors.text, textAlign: 'center' as const, fontSize: 13 },
  wide: { width: 46, color: colors.text, textAlign: 'center' as const, fontSize: 13 },
  pts: { width: 36, color: colors.accent, fontWeight: '800' as const, textAlign: 'center' as const, fontSize: 16 },
};
