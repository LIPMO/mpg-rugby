import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Share, Text, TextInput, View } from 'react-native';
import { BADGE_COLORS, BADGE_EMOJIS, TeamBadge, useTeamIdentities } from '../../components/TeamBadge';
import { Badge, Button, Card, ErrorText, H2, InfoBox, Loading, P, Row, Segmented } from '../../components/ui';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';
import { POSITION_LABELS, STATUS_LABEL } from '../../lib/rules';
import { colors, radius, spacing } from '../../lib/theme';
import type { LeagueDetail, RosterPlayer } from '../../lib/types';
import type { TeamIdentity } from '../../lib/types-social';
import { useApi } from '../../lib/useApi';

export function TeamTab({ detail, reload }: { detail: LeagueDetail; reload: () => void }) {
  const { league, members, me } = detail;
  const [viewMember, setViewMember] = useState<number>(me.id);
  const roster = useApi<{ team: { id: number; team_name: string; budget_remaining: number }; players: RosterPlayer[] }>(
    `/leagues/${league.id}/roster?memberId=${viewMember}`,
  );
  const identities = useTeamIdentities(league.id);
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
          <Pressable
            key={m.id}
            onPress={() => router.push(`/manager/${league.id}/${m.id}`)}
            accessibilityRole="button"
            accessibilityLabel={`Profil de ${m.team_name}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 }}
          >
            <TeamBadge team={identities.byMember.get(m.id) ?? m} size={26} />
            <Text style={{ color: colors.text, flex: 1 }}>
              {m.is_owner ? '👑 ' : ''}
              {m.team_name} <Text style={{ color: colors.faint }}>({m.username ?? 'compte supprimé'})</Text>
            </Text>
            <Text style={{ color: colors.muted }}>{m.roster_size} joueurs ›</Text>
          </Pressable>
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

      {identities.data ? (
        <IdentityEditor
          key={JSON.stringify(identities.byMember.get(me.id) ?? null)}
          leagueId={league.id}
          current={identities.byMember.get(me.id) ?? { member_id: me.id, team_name: me.team_name, badge_emoji: null, badge_color1: null, badge_color2: null, motto: null }}
          onSaved={() => void identities.reload()}
        />
      ) : null}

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

/** Écusson (emoji + 2 couleurs) et devise de mon équipe. */
function IdentityEditor({ leagueId, current, onSaved }: { leagueId: number; current: TeamIdentity; onSaved: () => void }) {
  const [emoji, setEmoji] = useState(current.badge_emoji ?? '🏉');
  const [color1, setColor1] = useState(current.badge_color1 ?? BADGE_COLORS[5]);
  const [color2, setColor2] = useState(current.badge_color2 ?? BADGE_COLORS[8]);
  const [motto, setMotto] = useState(current.motto ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api(`/leagues/${leagueId}/identity`, { method: 'PUT', body: { badgeEmoji: emoji, color1, color2, motto } });
      notify('Écusson enregistré 🛡️', 'Tes couleurs flottent désormais sur le classement et le Comptoir.');
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const swatches = (value: string, onChange: (c: string) => void, label: string) => (
    <Row style={{ flexWrap: 'wrap', gap: 6, marginBottom: spacing.sm }}>
      {BADGE_COLORS.map((c) => (
        <Pressable
          key={c}
          onPress={() => onChange(c)}
          accessibilityRole="button"
          accessibilityLabel={`${label} ${c}`}
          accessibilityState={{ selected: value === c }}
          style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: c, borderWidth: value === c ? 3 : 1, borderColor: value === c ? colors.accent : colors.border }}
        />
      ))}
    </Row>
  );

  return (
    <Card>
      <H2>🛡️ Écusson & devise</H2>
      <Row style={{ marginBottom: spacing.md }}>
        <TeamBadge team={{ team_name: current.team_name, badge_emoji: emoji, badge_color1: color1, badge_color2: color2 }} size={64} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{current.team_name}</Text>
          <Text style={{ color: colors.muted, fontStyle: 'italic' }}>{motto.trim() ? `« ${motto.trim()} »` : 'Pas encore de devise'}</Text>
        </View>
      </Row>
      <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 4 }}>Emblème</Text>
      <Row style={{ flexWrap: 'wrap', gap: 4, marginBottom: spacing.sm }}>
        {BADGE_EMOJIS.map((e) => (
          <Pressable
            key={e}
            onPress={() => setEmoji(e)}
            accessibilityRole="button"
            accessibilityLabel={`Emblème ${e}`}
            accessibilityState={{ selected: emoji === e }}
            style={{ padding: 4, borderRadius: radius.sm, borderWidth: 2, borderColor: emoji === e ? colors.accent : 'transparent' }}
          >
            <Text style={{ fontSize: 22 }}>{e}</Text>
          </Pressable>
        ))}
      </Row>
      <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 4 }}>Couleur 1</Text>
      {swatches(color1, setColor1, 'Couleur 1')}
      <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 4 }}>Couleur 2</Text>
      {swatches(color2, setColor2, 'Couleur 2')}
      <Text style={{ color: colors.muted, fontSize: 13, marginBottom: 4 }}>Devise ({motto.length}/80)</Text>
      <TextInput
        value={motto}
        onChangeText={setMotto}
        maxLength={80}
        placeholder="Ex. « Jamais sans mon pilier »"
        placeholderTextColor={colors.faint}
        style={{
          backgroundColor: colors.field,
          color: colors.text,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radius.md,
          paddingHorizontal: spacing.md,
          paddingVertical: 10,
          marginBottom: spacing.sm,
        }}
      />
      <ErrorText>{error}</ErrorText>
      <Button title="Enregistrer mon écusson" onPress={save} loading={busy} />
    </Card>
  );
}
