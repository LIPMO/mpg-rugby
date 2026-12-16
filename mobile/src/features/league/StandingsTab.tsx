import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, ErrorText, H2, InfoBox, P } from '../../components/ui';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';
import { formatDate, ratingColor } from '../../lib/rules';
import { colors, spacing } from '../../lib/theme';
import type { LeagueDetail, LeagueStats, StatPlayer } from '../../lib/types';
import { useApi } from '../../lib/useApi';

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
      {league.status !== 'mercato' ? <StatsSection leagueId={league.id} /> : null}
    </View>
  );
}

/** Statistiques de la ligue : meilleurs marqueurs, hommes de la journée, records. */
function StatsSection({ leagueId }: { leagueId: number }) {
  const { data, error } = useApi<LeagueStats>(`/leagues/${leagueId}/stats`);
  const [mode, setMode] = useState<'points' | 'rating' | 'virtual'>('points');
  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data || data.gameweeksPlayed === 0) return null;
  const list = mode === 'points' ? data.topScorers : mode === 'rating' ? data.topRated : data.virtualKings;
  const { bestScore, biggestWin, mostTries } = data.records;
  const openFixture = (id: number) => router.push(`/match/${leagueId}/${id}`);

  return (
    <View style={{ marginTop: spacing.lg }}>
      <H2>📊 Stats de la ligue</H2>
      <Card>
        <View style={{ flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.sm }}>
          {(
            [
              ['points', '🎯 Points'],
              ['rating', '⭐ Notes'],
              ['virtual', '✨ Virtuels'],
            ] as const
          ).map(([v, label]) => (
            <Pressable
              key={v}
              onPress={() => setMode(v)}
              style={{
                flex: 1,
                paddingVertical: 6,
                borderRadius: 8,
                alignItems: 'center',
                backgroundColor: mode === v ? colors.accent : colors.cardAlt,
              }}
            >
              <Text style={{ color: mode === v ? colors.bg : colors.text, fontWeight: '700', fontSize: 13 }}>{label}</Text>
            </Pressable>
          ))}
        </View>
        {list.length === 0 ? <P muted>Personne pour l’instant.</P> : null}
        {list.map((p, i) => (
          <StatRow key={`${p.team}:${p.playerId}`} rank={i + 1} p={p} mode={mode} leagueId={leagueId} />
        ))}
      </Card>

      <H2>🏅 Hommes de la journée</H2>
      <Card>
        {data.mvps.map((m) => (
          <Pressable
            key={m.gameweek}
            onPress={() => router.push(`/player/${leagueId}/${m.playerId}`)}
            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }}
          >
            <Text style={{ width: 46, color: colors.muted, fontWeight: '700' }}>J{m.gameweek}</Text>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.text, fontWeight: '600' }}>{m.name}</Text>
              <Text style={{ color: colors.faint, fontSize: 12 }}>{m.team}</Text>
            </View>
            <Text style={{ color: ratingColor(m.rating), fontWeight: '700', width: 40, textAlign: 'center' }}>{m.rating}</Text>
            <Text style={{ color: colors.gold, fontWeight: '800', width: 48, textAlign: 'right' }}>{m.points} pts</Text>
          </Pressable>
        ))}
      </Card>

      <H2>📜 Records</H2>
      <Card>
        {bestScore ? (
          <Record emoji="💥" label="Plus gros score" value={`${bestScore.score} pts — ${bestScore.team} (J${bestScore.gameweek})`} onPress={() => openFixture(bestScore.fixtureId)} />
        ) : null}
        {biggestWin ? (
          <Record
            emoji="🪓"
            label="Plus large victoire"
            value={`${biggestWin.winner} ${biggestWin.score} ${biggestWin.loser} (J${biggestWin.gameweek})`}
            onPress={() => openFixture(biggestWin.fixtureId)}
          />
        ) : null}
        {mostTries ? (
          <Record emoji="🏉" label="Le plus d’essais" value={`${mostTries.tries} essais — ${mostTries.team} (J${mostTries.gameweek})`} onPress={() => openFixture(mostTries.fixtureId)} />
        ) : null}
      </Card>
    </View>
  );
}

function StatRow({ rank, p, mode, leagueId }: { rank: number; p: StatPlayer; mode: 'points' | 'rating' | 'virtual'; leagueId: number }) {
  const value = mode === 'points' ? `${p.points} pts` : mode === 'rating' ? p.averageRating.toFixed(2) : `${p.virtualTries} ✨`;
  return (
    <Pressable
      onPress={() => router.push(`/player/${leagueId}/${p.playerId}`)}
      style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }}
    >
      <Text style={{ width: 24, color: rank <= 3 ? colors.gold : colors.muted, fontWeight: '800' }}>{rank}</Text>
      <Text style={{ width: 36, color: colors.accent, fontWeight: '800', fontSize: 11 }}>{p.position ?? ''}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: '600' }}>
          {p.name}
          {p.mvps ? ` ${'🏅'.repeat(Math.min(p.mvps, 3))}` : ''}
        </Text>
        <Text style={{ color: colors.faint, fontSize: 12 }}>
          {p.team} • {p.appearances} match(s) • {p.realTries} essai(s)
        </Text>
      </View>
      <Text style={{ color: mode === 'rating' ? ratingColor(p.averageRating) : colors.gold, fontWeight: '800' }}>{value}</Text>
    </Pressable>
  );
}

function Record({ emoji, label, value, onPress }: { emoji: string; label: string; value: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingVertical: 8, borderTopWidth: 1, borderColor: colors.border }}>
      <Text style={{ color: colors.muted, fontSize: 12 }}>
        {emoji} {label}
      </Text>
      <Text style={{ color: colors.text, fontWeight: '600' }}>{value}</Text>
    </Pressable>
  );
}

const cell = {
  head: { color: colors.muted, fontWeight: '700' as const, fontSize: 12 },
  rank: { width: 22, color: colors.muted, fontWeight: '700' as const },
  team: { flex: 1, paddingRight: 4 },
  num: { width: 48, color: colors.text, textAlign: 'center' as const, fontSize: 13 },
  pts: { width: 36, color: colors.accent, fontWeight: '800' as const, textAlign: 'center' as const, fontSize: 16 },
};
