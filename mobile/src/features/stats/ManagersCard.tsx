// 44. Statistiques par manager : forme, série en cours, moyennes, meilleur et pire match.
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Card, ErrorText, H2, Loading, P } from '../../components/ui';
import { dec } from '../../lib/rules';
import { colors, spacing } from '../../lib/theme';
import type { ManagerMatch, ManagerStats, Outcome } from '../../lib/types-stats';
import { useApi } from '../../lib/useApi';

const OUTCOME: Record<Outcome, { color: string; label: string; plural: string }> = {
  V: { color: colors.success, label: 'victoire', plural: 'victoires' },
  N: { color: colors.muted, label: 'nul', plural: 'nuls' },
  D: { color: colors.danger, label: 'défaite', plural: 'défaites' },
};

export function FormPills({ form }: { form: Outcome[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: 4 }} accessible accessibilityLabel={`Forme : ${form.map((o) => OUTCOME[o].label).join(', ')}`}>
      {form.map((o, i) => (
        <View key={i} style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: OUTCOME[o].color, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.bg, fontWeight: '900', fontSize: 11 }}>{o}</Text>
        </View>
      ))}
    </View>
  );
}

function MatchLine({ label, m, leagueId }: { label: string; m: ManagerMatch; leagueId: number }) {
  return (
    <Pressable onPress={() => router.push(`/match/${leagueId}/${m.fixtureId}`)} style={{ flexDirection: 'row', paddingVertical: 2 }}>
      <Text style={{ color: colors.muted, fontSize: 12, width: 92 }}>{label}</Text>
      <Text style={{ color: colors.text, fontSize: 12, flex: 1 }} numberOfLines={1}>
        J{m.gameweek} : {m.scored}–{m.conceded} contre {m.opponent}
      </Text>
    </Pressable>
  );
}

export function ManagersCard({ leagueId }: { leagueId: number }) {
  const { data, error, loading } = useApi<ManagerStats>(`/leagues/${leagueId}/stats/managers`);
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return loading ? <Loading /> : null;
  const list = [...data.managers].sort((a, b) => Number(b.member_id === data.myMemberId) - Number(a.member_id === data.myMemberId));

  return (
    <>
      <H2>🧢 Les managers</H2>
      {list.map((m) => (
        <Card key={m.member_id} style={m.member_id === data.myMemberId ? { borderColor: colors.accent } : undefined}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{m.team_name}</Text>
              <Text style={{ color: colors.faint, fontSize: 12 }}>
                {m.username ?? '—'} • {m.won}V {m.drawn}N {m.lost}D
              </Text>
            </View>
            {m.form.length ? <FormPills form={m.form} /> : null}
          </View>
          {m.played === 0 ? (
            <P muted>Pas encore de match joué.</P>
          ) : (
            <>
              <Text style={{ color: colors.text, marginBottom: 4 }}>
                {m.streak ? `Série en cours : ${m.streak.count} ${m.streak.count > 1 ? OUTCOME[m.streak.outcome].plural : OUTCOME[m.streak.outcome].label}` : ''}
                {m.streak?.outcome === 'V' && m.streak.count >= 3 ? ' 🔥' : ''}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 4 }}>
                Moyenne : <Text style={{ color: colors.success, fontWeight: '700' }}>{dec(m.averageFor)}</Text> marqués •{' '}
                <Text style={{ color: colors.danger, fontWeight: '700' }}>{dec(m.averageAgainst)}</Text> encaissés
              </Text>
              {m.best ? <MatchLine label="💪 Meilleur match" m={m.best} leagueId={leagueId} /> : null}
              {m.worst && m.played > 1 ? <MatchLine label="😬 Pire match" m={m.worst} leagueId={leagueId} /> : null}
            </>
          )}
        </Card>
      ))}
    </>
  );
}
