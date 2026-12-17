// Accueil : mes ligues + créer / rejoindre une ligue
import { Link, Stack, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChangePasswordForm } from '../features/ChangePassword';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { InstallBanner } from '../components/InstallBanner';
import { UpdateBanner } from '../components/UpdateBanner';
import { Badge, Button, Card, ErrorText, H2, Input, Loading, P, Row, Screen } from '../components/ui';
import { api } from '../lib/api';
import { formatDate, STATUS_LABEL } from '../lib/rules';
import { getSeenMap } from '../lib/seen';
import { syncNotifications } from '../lib/notifications';
import { useSession } from '../lib/session';
import { colors, fs, spacing, useDisplaySettings } from '../lib/theme';
import { getPendingInvite, HeaderIcon, HelpButton, NotificationBell, OfflineBanner } from '../features/ux';
import type { Deadline } from '../lib/types-ux';
import type { League, LeagueSummary } from '../lib/types';
import { useApi } from '../lib/useApi';

export default function Home() {
  const { user } = useSession();
  const { data, error, loading, reload, offlineSince } = useApi<LeagueSummary[]>('/leagues');
  useDisplaySettings();
  const unread = useApi<{ unread: number }>('/me/notifications/unread-count');
  const deadlines = useApi<{ now: string; deadlines: Deadline[] }>('/me/deadlines');
  const reloadUnread = unread.reload;
  const reloadDeadlines = deadlines.reload;
  const refreshAll = useCallback(() => {
    void reload();
    void reloadUnread();
    void reloadDeadlines();
  }, [reload, reloadUnread, reloadDeadlines]);
  const [seen, setSeen] = useState<Record<number, number>>({});
  const ids = (data ?? []).map((l) => l.id).join(',');
  // Recharge en revenant sur l'accueil (compo validée, messages lus…).
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) firstFocus.current = false;
      else {
        void reload();
        void reloadUnread();
        void reloadDeadlines();
      }
      // Lien d'invitation ouvert avant la connexion : on reprend où on en était.
      void getPendingInvite().then((code) => (code ? router.push(`/rejoindre?code=${encodeURIComponent(code)}`) : undefined));
      // Remet à jour les rappels de compo (ex. compo validée → plus de rappel).
      void syncNotifications().catch(() => undefined);
    }, [reload, reloadUnread, reloadDeadlines]),
  );
  useFocusEffect(
    useCallback(() => {
      if (ids) void getSeenMap(ids.split(',').map(Number)).then(setSeen);
    }, [ids]),
  );
  const [form, setForm] = useState<'none' | 'create' | 'join'>('none');
  const [name, setName] = useState('');
  const [teamName, setTeamName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setFormError(null);
    try {
      const league =
        form === 'create'
          ? await api<League>('/leagues', { method: 'POST', body: { name, teamName } })
          : await api<League>('/leagues/join', { method: 'POST', body: { code, teamName } });
      setForm('none');
      setName('');
      setCode('');
      setTeamName('');
      await reload();
      router.push(`/league/${league.id}`);
    } catch (e) {
      setFormError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen refreshing={loading} onRefresh={refreshAll}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Row style={{ gap: 2 }}>
              <HeaderIcon label="Rechercher un joueur ou une ligue" onPress={() => router.push('/recherche')}>
                🔍
              </HeaderIcon>
              <NotificationBell unread={unread.data?.unread ?? 0} />
              <HelpButton screen="home" />
              <Link href="/settings" asChild>
                <Pressable hitSlop={12} accessibilityRole="button" accessibilityLabel="Réglages" style={{ paddingHorizontal: 6 }}>
                  <Text style={{ color: colors.text, fontSize: 20 }}>⚙️</Text>
                </Pressable>
              </Link>
            </Row>
          ),
        }}
      />
      <AnnouncementBanner />
      {user?.mustChangePassword ? (
        <Card>
          <H2>🔑 Choisis ton mot de passe</H2>
          <ChangePasswordForm provisional />
        </Card>
      ) : null}
      <UpdateBanner />
      <InstallBanner />
      <P muted>Salut {user?.username} 👋</P>
      <OfflineBanner since={offlineSince} />
      <NextDeadline deadlines={deadlines.data?.deadlines ?? []} onExpired={reloadDeadlines} />
      <H2>Mes ligues</H2>
      {loading && !data ? <Loading /> : null}
      <ErrorText>{error}</ErrorText>
      {data && data.length === 0 ? (
        <Card>
          <P>Tu n’es dans aucune ligue pour l’instant.</P>
          <P muted style={{ marginBottom: 0 }}>Crée la tienne et partage le code à tes potes, ou rejoins une ligue avec un code d’invitation.</P>
        </Card>
      ) : null}
      {data?.map((l) => (
        <Pressable key={l.id} onPress={() => router.push(`/league/${l.id}`)}>
          <Card>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={{ color: colors.text, fontSize: 18, fontWeight: '700', flex: 1 }}>{l.name}</Text>
              <Badge label={STATUS_LABEL[l.status].label} color={STATUS_LABEL[l.status].color} />
            </Row>
            <P muted style={{ marginTop: spacing.xs, marginBottom: 0 }}>
              {l.team_name} • {l.member_count}/{l.max_members} managers
              {l.rank ? ` • ${['🥇 ', '🥈 ', '🥉 '][l.rank - 1] ?? ''}${l.rank === 1 ? '1er' : `${l.rank}e`}` : ''}
            </P>
            <LeagueAlerts l={l} unread={l.last_message_id > (seen[l.id] ?? 0)} />
          </Card>
        </Pressable>
      ))}

      {form === 'none' ? (
        <Row style={{ marginTop: spacing.md }}>
          <Button title="➕ Créer une ligue" onPress={() => setForm('create')} style={{ flex: 1 }} />
          <Button title="🔑 Rejoindre" variant="secondary" onPress={() => setForm('join')} style={{ flex: 1 }} />
        </Row>
      ) : (
        <Card style={{ marginTop: spacing.md }}>
          <H2>{form === 'create' ? 'Nouvelle ligue' : 'Rejoindre une ligue'}</H2>
          {form === 'create' ? (
            <Input label="Nom de la ligue" value={name} onChangeText={setName} placeholder="La ligue du comptoir" maxLength={40} />
          ) : (
            <Input label="Code d'invitation" value={code} onChangeText={(t) => setCode(t.toUpperCase())} autoCapitalize="characters" placeholder="ABC123" maxLength={12} />
          )}
          <Input label="Nom de ton équipe" value={teamName} onChangeText={setTeamName} placeholder="Les Saucissons Volants" maxLength={40} />
          <ErrorText>{formError}</ErrorText>
          <Button title={form === 'create' ? 'Créer la ligue' : 'Rejoindre'} onPress={submit} loading={busy} />
          <Button title="Annuler" variant="ghost" onPress={() => setForm('none')} />
        </Card>
      )}
      <View style={{ height: spacing.xl }} />
    </Screen>
  );
}

/** Ce qui attend le manager dans cette ligue : compo à valider, enchères, messages. */
function LeagueAlerts({ l, unread }: { l: LeagueSummary; unread: boolean }) {
  const lines: { text: string; color: string }[] = [];
  if (l.status === 'mercato') {
    lines.push(
      l.pending_bids > 0
        ? { text: `🤫 ${l.pending_bids} enchère(s) secrète(s) en cours (tour ${l.mercato_round})`, color: colors.gold }
        : { text: `💰 Mercato ouvert (tour ${l.mercato_round}) : place tes enchères !`, color: colors.warning },
    );
  }
  if (l.status === 'season' && l.next_match) {
    const nm = l.next_match;
    lines.push(
      nm.lineup_saved
        ? { text: `✅ Compo prête pour la J${nm.gameweek} contre ${nm.opponent}`, color: colors.success }
        : { text: `⚠️ Compo à valider avant ${formatDate(nm.first_kickoff)} contre ${nm.opponent}`, color: colors.warning },
    );
  }
  if (unread) lines.push({ text: '🍺 Nouveaux messages au Comptoir', color: colors.accent });
  if (lines.length === 0) return null;
  return (
    <View style={{ marginTop: spacing.sm, gap: 2 }}>
      {lines.map((x) => (
        <Text key={x.text} style={{ color: x.color, fontSize: 13, fontWeight: '600' }}>
          {x.text}
        </Text>
      ))}
    </View>
  );
}

/** Carte « Prochaine échéance » : compte à rebours vers le prochain verrouillage de compo / fin de mercato / clôture. */
function NextDeadline({ deadlines, onExpired }: { deadlines: Deadline[]; onExpired: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const upcoming = deadlines.filter((d) => new Date(d.at).getTime() > now);
  const next = upcoming[0];
  const nextAt = next ? new Date(next.at).getTime() : null;
  useEffect(() => {
    if (!nextAt) return;
    const remaining = nextAt - Date.now();
    // Toutes les secondes dans la dernière heure, sinon toutes les 30 s.
    const t = setInterval(() => setNow(Date.now()), remaining < 3600_000 ? 1000 : 30_000);
    return () => clearInterval(t);
  }, [nextAt]);
  useEffect(() => {
    if (deadlines.length > 0 && !next) onExpired();
  }, [deadlines.length, next, onExpired]);

  return (
    <Card style={{ borderColor: colors.accent }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <H2 style={{ marginBottom: 0, flex: 1 }}>⏰ Prochaine échéance</H2>
        <Pressable accessibilityRole="button" accessibilityLabel="Ouvrir le calendrier des journées" hitSlop={8} onPress={() => router.push(next ? `/calendrier?leagueId=${next.leagueId}` : '/calendrier')}>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: fs(14) }}>📅 Calendrier ›</Text>
        </Pressable>
      </Row>
      {next ? (
        <Pressable accessibilityRole="button" onPress={() => router.push(next.link as never)} style={{ marginTop: spacing.sm }}>
          <Text style={{ color: colors.text, fontSize: fs(30), fontWeight: '900', fontVariant: ['tabular-nums'] }}>{countdown(nextAt! - now)}</Text>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: fs(14) }}>{next.title}</Text>
          <Text style={{ color: colors.muted, fontSize: fs(12) }}>
            {next.leagueName} • {formatDate(next.at)}
          </Text>
          {upcoming.length > 1 ? (
            <Text style={{ color: colors.faint, fontSize: fs(12), marginTop: spacing.xs }}>
              Ensuite : {upcoming[1].title} ({upcoming[1].leagueName}, {formatDate(upcoming[1].at)})
            </Text>
          ) : null}
        </Pressable>
      ) : (
        <P muted style={{ marginTop: spacing.sm, marginBottom: 0 }}>Rien d’urgent : profites-en pour chambrer au Comptoir 🍺</P>
      )}
    </Card>
  );
}

function countdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  if (d > 0) return `${d} j ${two(h)} h ${two(m)} min`;
  if (h > 0) return `${h} h ${two(m)} min ${two(s)} s`;
  return `${m} min ${two(s)} s`;
}
