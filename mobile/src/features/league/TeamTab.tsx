import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { Badge, Button, Card, ErrorText, H2, InfoBox, Loading, P, Row, Segmented } from '../../components/ui';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';
import { POSITION_LABELS, STATUS_LABEL } from '../../lib/rules';
import { colors, spacing } from '../../lib/theme';
import type { LeagueDetail, RosterPlayer } from '../../lib/types';
import { useApi } from '../../lib/useApi';

export function TeamTab({ detail, reload }: { detail: LeagueDetail; reload: () => void }) {
  const { league, members, me } = detail;
  const [viewMember, setViewMember] = useState<number>(me.id);
  const roster = useApi<{ team: { id: number; team_name: string; budget_remaining: number }; players: RosterPlayer[] }>(
    `/leagues/${league.id}/roster?memberId=${viewMember}`,
  );
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function invite() {
    const message = `Rejoins ma ligue « ${league.name} » sur Mon Brémus 🏉 ! Code d'invitation : ${league.invite_code}`;
    try {
      await Share.share({ message });
    } catch {
      notify("Code d'invitation", league.invite_code);
    }
  }

  async function startSeason() {
    const ok = await confirm(
      'Lancer la saison ?',
      `Le calendrier aller-retour sera généré pour les ${members.length} managers et le mercato initial sera clos. Plus personne ne pourra rejoindre la ligue.`,
      'Lancer',
    );
    if (!ok) return;
    setStarting(true);
    setError(null);
    try {
      const r = await api<{ startGameweek: number; rounds: number }>(`/leagues/${league.id}/start`, { method: 'POST' });
      notify('C’est parti ! 🏉', `${r.rounds} journées au programme, à partir de la journée ${r.startGameweek} du Top 14.`);
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  }

  async function release(p: RosterPlayer) {
    const ok = await confirm(`Libérer ${p.first_name} ${p.last_name} ?`, `Tu récupères 50 % du prix payé (${Math.floor((p.paid ?? 0) / 2)}).`, 'Libérer', true);
    if (!ok) return;
    try {
      await api(`/leagues/${league.id}/release`, { method: 'POST', body: { playerId: p.id } });
      roster.reload();
      reload();
    } catch (e) {
      notify('Erreur', (e as Error).message);
    }
  }

  return (
    <View>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <H2 style={{ marginBottom: 0, flex: 1 }}>{league.name}</H2>
          <Badge label={STATUS_LABEL[league.status].label} color={STATUS_LABEL[league.status].color} />
        </Row>
        <P muted style={{ marginTop: spacing.sm }}>
          {members.length}/{league.max_members} managers • Budget de départ {league.budget}
        </P>
        <View style={{ alignItems: 'center', marginVertical: spacing.md }}>
          <Text style={{ color: colors.muted }}>Code d’invitation</Text>
          <Text selectable style={{ color: colors.gold, fontSize: 34, fontWeight: '900', letterSpacing: 6 }}>{league.invite_code}</Text>
        </View>
        <Button title="📤 Partager le code" variant="secondary" onPress={invite} />
      </Card>

      <Card>
        <H2>Managers</H2>
        {members.map((m) => (
          <Row key={m.id} style={{ paddingVertical: 6, justifyContent: 'space-between' }}>
            <Text style={{ color: colors.text, flex: 1 }}>
              {m.is_owner ? '👑 ' : ''}
              {m.team_name} <Text style={{ color: colors.faint }}>({m.username ?? 'compte supprimé'})</Text>
            </Text>
            <Text style={{ color: colors.muted }}>{m.roster_size} joueurs</Text>
          </Row>
        ))}
        {league.is_owner && league.status === 'mercato' ? (
          <>
            <InfoBox>
              Quand tout le monde a recruté (au moins 15 joueurs chacun, idéalement 23), lance la saison. Il faut un nombre pair de managers (2, 4, 6 ou 8).
            </InfoBox>
            <ErrorText>{error}</ErrorText>
            <Button title="🚀 Lancer la saison" variant="success" onPress={startSeason} loading={starting} />
          </>
        ) : null}
      </Card>

      <H2>Effectifs</H2>
      <Segmented<string> value={String(viewMember)} onChange={(v) => setViewMember(Number(v))} options={members.map((m) => ({ value: String(m.id), label: m.team_name }))} />
      <Card style={{ marginTop: spacing.sm }}>
        {roster.loading && !roster.data ? <Loading /> : null}
        <ErrorText>{roster.error}</ErrorText>
        {roster.data ? (
          <>
            {viewMember === me.id ? <P muted>Budget restant : {roster.data.team.budget_remaining}</P> : null}
            {roster.data.players.length === 0 ? <P muted>Aucun joueur pour l’instant.</P> : null}
            {roster.data.players.map((p) => (
              <Row key={p.id} style={{ paddingVertical: 7, borderTopWidth: 1, borderColor: colors.border }}>
                <Text style={{ width: 40, color: colors.accent, fontWeight: '800', fontSize: 12 }}>{p.position}</Text>
                <Pressable style={{ flex: 1 }} onPress={() => router.push(`/player/${league.id}/${p.id}`)}>
                  <Text style={{ color: colors.text }}>
                    {p.first_name} {p.last_name}
                  </Text>
                  <Text style={{ color: colors.muted, fontSize: 12 }}>
                    {POSITION_LABELS[p.position]} • {p.club} • fiche ›
                  </Text>
                </Pressable>
                <Text style={{ color: colors.gold, fontWeight: '700', marginRight: spacing.sm }}>{p.paid}</Text>
                {viewMember === me.id ? (
                  <Pressable onPress={() => release(p)} hitSlop={8}>
                    <Text style={{ color: colors.danger }}>Libérer</Text>
                  </Pressable>
                ) : null}
              </Row>
            ))}
          </>
        ) : null}
      </Card>
    </View>
  );
}
