// Accueil : le tableau de bord du comptoir (salut, échéance, raccourcis, ligues, créer / rejoindre).
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { LeagueEmblem } from '../components/LeagueEmblem';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChangePasswordForm } from '../features/ChangePassword';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { InstallBanner } from '../components/InstallBanner';
import { UpdateBanner } from '../components/UpdateBanner';
import { Badge, Button, Card, CountBadge, ErrorText, FadeIn, H2, haptic, IconButton, Input, Loading, P, Row, Screen, SectionTitle, UserAvatar } from '../components/ui';
import { api } from '../lib/api';
import { countdown } from '../lib/countdown';
import { formatDate, STATUS_LABEL } from '../lib/rules';
import { getSeenMap } from '../lib/seen';
import { syncNotifications } from '../lib/notifications';
import { useSession } from '../lib/session';
import { alpha, colors, fonts, fs, glass, radius, spacing, useDisplaySettings } from '../lib/theme';
import { plural, typo } from '../lib/typo';
import { LiveDuels, RoundTicker } from '../features/home/cards';
import { QuickLeague } from '../features/play/leagues';
import { getPendingInvite, OfflineBanner } from '../features/ux';
import type { Deadline } from '../lib/types-ux';
import type { League, LeagueSummary } from '../lib/types';
import type { PronoRound } from '../lib/types-play';
import { useApi } from '../lib/useApi';
import { usePolling } from '../lib/usePolling';

/** Salut selon l'heure : de l'apéro du soir au café du matin. */
function greeting(d = new Date()): { title: string; line: string } {
  const h = d.getHours();
  if (h < 5) return { title: 'Bonne nuit', line: 'Les derniers au comptoir, on range les chaises\u00a0🌙' };
  if (h < 11) return { title: 'Bonjour', line: 'Café serré et compo à valider\u00a0☕' };
  if (h < 14) return { title: 'Bon appétit', line: 'Planche saucisson à midi, c’est permis\u00a0🌭' };
  if (h < 18) return { title: 'Bon après-midi', line: 'Une tranche de saucisson en attendant le coup d’envoi' };
  if (h < 22) return { title: 'L’apéro est servi', line: 'Saucisson coupé, mousses fraîches, on parle rugby\u00a0🍻' };
  return { title: 'Bonsoir', line: 'Dernière tournée avant le coup de sifflet\u00a0🏉' };
}

function Shortcut({ icon, label, onPress, badge }: { icon: string; label: string; onPress: () => void; badge?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${plural(badge, 'nouveau', 'nouveaux')}` : label}
      onPress={() => {
        haptic();
        onPress();
      }}
      style={({ pressed }) => [
        glass(),
        { flexBasis: '30%', flexGrow: 1, alignItems: 'center', paddingVertical: spacing.md, borderRadius: radius.lg, transform: [{ scale: pressed ? 0.96 : 1 }] },
      ]}
    >
      <View>
        <Text style={{ fontSize: 26 }}>{icon}</Text>
        {badge ? <CountBadge n={badge} style={{ position: 'absolute', top: -4, right: -14 }} /> : null}
      </View>
      <Text numberOfLines={1} style={{ color: colors.text, fontSize: 13, fontWeight: '700', marginTop: 6, fontFamily: fonts.family }}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function Home() {
  const { user } = useSession();
  const { data, error, loading, reload, offlineSince } = useApi<LeagueSummary[]>('/leagues');
  useDisplaySettings();
  const unread = useApi<{ unread: number }>('/me/notifications/unread-count');
  const deadlines = useApi<{ now: string; deadlines: Deadline[] }>('/me/deadlines');
  const round = useApi<PronoRound>('/pronos');
  const reloadUnread = unread.reload;
  const reloadDeadlines = deadlines.reload;
  const reloadRound = round.reload;
  const refreshAll = useCallback(() => {
    void reload();
    void reloadUnread();
    void reloadDeadlines();
    void reloadRound();
  }, [reload, reloadUnread, reloadDeadlines, reloadRound]);
  usePolling(() => void reloadRound(), 60_000, !!round.data?.matches.some((m) => m.status === 'live'));
  const [seen, setSeen] = useState<Record<number, number>>({});
  const ids = (data ?? []).map((l) => l.id).join(',');
  // Recharge en revenant sur l'accueil (compo validée, messages lus…).
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) firstFocus.current = false;
      else refreshAll();
      // Lien d'invitation ouvert avant la connexion : on reprend où on en était.
      void getPendingInvite().then((code) => (code ? router.push(`/rejoindre?code=${encodeURIComponent(code)}`) : undefined));
      // Remet à jour les rappels de compo (ex. compo validée → plus de rappel).
      void syncNotifications().catch(() => undefined);
    }, [refreshAll]),
  );
  useFocusEffect(
    useCallback(() => {
      if (ids) void getSeenMap(ids.split(',').map(Number)).then(setSeen);
    }, [ids]),
  );
  const [form, setForm] = useState<'none' | 'create' | 'join' | 'quick'>('none');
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

  const g = greeting();
  const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const bell = unread.data?.unread ?? 0;

  return (
    <Screen
      refreshing={loading}
      onRefresh={refreshAll}
      title={g.title}
      subtitle={today}
      right={
        <>
          <IconButton label="Rechercher un joueur ou une ligue" onPress={() => router.push('/recherche')}>
            🔍
          </IconButton>
          <IconButton label={bell ? `Notifications, ${bell} non lue(s)` : 'Notifications'} badge={bell} onPress={() => router.push('/notifications')}>
            🔔
          </IconButton>
          <Pressable accessibilityRole="button" accessibilityLabel="Réglages et compte" hitSlop={6} onPress={() => router.push('/settings')} style={({ pressed }) => ({ marginLeft: 4, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
            <UserAvatar name={user?.username ?? '?'} size={40} />
          </Pressable>
        </>
      }
    >
      <AnnouncementBanner />
      {user?.mustChangePassword ? (
        <Card>
          <H2>🔑 Choisis ton mot de passe</H2>
          <ChangePasswordForm provisional />
        </Card>
      ) : null}
      <UpdateBanner />
      <InstallBanner />
      <OfflineBanner since={offlineSince} />

      <FadeIn>
        <View style={{ borderRadius: radius.lg, overflow: 'hidden', marginBottom: spacing.md, borderWidth: 1, borderColor: 'rgba(255,207,122,0.25)' }}>
          <LinearGradient colors={['rgba(245,165,36,0.32)', 'rgba(180,35,44,0.22)', 'rgba(31,111,74,0.12)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: spacing.lg }}>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.text, fontSize: fs(22), fontWeight: '800', letterSpacing: -0.4, fontFamily: fonts.family }}>Salut {user?.username} 👋</Text>
                <Text style={{ color: colors.muted, fontSize: fs(14), marginTop: 4, lineHeight: 20 }}>{g.line}</Text>
              </View>
              <Text style={{ fontSize: 40 }}>🌭</Text>
            </Row>
            {data?.length ? (
              <Row style={{ marginTop: spacing.md, flexWrap: 'wrap' }}>
                <Badge label={`${data.length} ligue${data.length > 1 ? 's' : ''}`} color={colors.amberSoft} />
                {data.some((l) => l.status === 'season' && l.next_match && !l.next_match.lineup_saved) ? <Badge label="Compo à valider" color={colors.warning} /> : null}
                {data.some((l) => l.status === 'mercato') ? <Badge label="Mercato ouvert" color={colors.rose} /> : null}
              </Row>
            ) : null}
          </LinearGradient>
        </View>
      </FadeIn>

      <LiveDuels />
      {data?.length ? (
        <FadeIn delay={60}>
          <NextDeadline deadlines={deadlines.data?.deadlines ?? []} onExpired={reloadDeadlines} />
        </FadeIn>
      ) : null}
      {data && data.length === 0 ? (
        <FadeIn delay={60}>
          <QuickLeague onCreated={() => void reloadDeadlines()} />
        </FadeIn>
      ) : null}
      {round.data?.matches.length ? (
        <FadeIn delay={90}>
          <RoundTicker round={round.data} />
        </FadeIn>
      ) : null}

      <FadeIn delay={120}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.md }}>
          <Shortcut icon="⚔️" label="Duel express" onPress={() => router.push('/duel')} />
          <Shortcut icon="🔮" label="Pronos" badge={round.data?.matches.filter((m) => m.open && !m.prono).length} onPress={() => router.push('/pronos')} />
          <Shortcut icon="🎯" label="Mini-jeux" onPress={() => router.push('/jeux')} />
          <Shortcut icon="🏟️" label="Top 14" onPress={() => router.push('/top14')} />
          <Shortcut icon="📅" label="Calendrier" onPress={() => router.push('/calendrier')} />
          <Shortcut icon="📖" label="Règles" onPress={() => router.push('/rules')} />
        </View>
      </FadeIn>

      <SectionTitle right={data?.length ? <Text style={{ color: colors.faint, fontSize: 13 }}>{data.length}</Text> : null}>🏆 Mes ligues</SectionTitle>
      {loading && !data ? <Loading /> : null}
      <ErrorText>{error}</ErrorText>
      {data && data.length === 0 ? (
        <Card>
          <Text style={{ fontSize: 36, textAlign: 'center' }}>🏉</Text>
          <P style={{ textAlign: 'center', fontWeight: '700' }}>Tu n’es dans aucune ligue pour l’instant.</P>
          <P muted style={{ marginBottom: 0, textAlign: 'center' }}>Lance une partie express juste au-dessus, crée la tienne pour tes potes, ou rejoins-les avec leur code.</P>
        </Card>
      ) : null}
      {data?.map((l, i) => {
        const st = STATUS_LABEL[l.status];
        return (
          <FadeIn key={l.id} delay={160 + Math.min(i, 6) * 40}>
            <Card onPress={() => router.push(`/league/${l.id}`)} accessibilityLabel={`Ligue ${l.name}`}>
              <Row style={{ alignItems: 'center' }}>
                <LeagueEmblem name={l.name} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontSize: fs(18), fontWeight: '800', letterSpacing: -0.3, fontFamily: fonts.family }}>
                    {l.name}
                  </Text>
                  <Text numberOfLines={1} style={{ color: colors.muted, fontSize: fs(13), marginTop: 2 }}>
                    {l.team_name} · {l.member_count}/{l.max_members} managers
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Badge label={st.label} color={st.color} />
                  {l.rank ? (
                    <Text style={{ color: l.rank === 1 ? colors.gold : colors.text, fontWeight: '800', fontSize: fs(14) }}>
                      {['🥇 ', '🥈 ', '🥉 '][l.rank - 1] ?? ''}
                      {l.rank === 1 ? '1er' : `${l.rank}e`}
                    </Text>
                  ) : null}
                </View>
              </Row>
              <LeagueAlerts l={l} unread={l.last_message_id > (seen[l.id] ?? 0)} />
            </Card>
          </FadeIn>
        );
      })}

      {form === 'none' ? (
        <>
          <Row style={{ marginTop: spacing.sm, flexWrap: 'wrap' }}>
            <Button title="➕ Créer une ligue" onPress={() => setForm('create')} style={{ flexGrow: 1 }} />
            <Button title="🔑 Rejoindre" variant="secondary" onPress={() => setForm('join')} style={{ flexGrow: 1 }} />
          </Row>
          {data?.length ? <Button title="⚡ Partie express contre des bots" variant="ghost" onPress={() => setForm('quick')} /> : null}
        </>
      ) : form === 'quick' ? (
        <FadeIn style={{ marginTop: spacing.sm }}>
          <QuickLeague onCancel={() => setForm('none')} onCreated={refreshAll} />
        </FadeIn>
      ) : (
        <FadeIn>
          <Card strong style={{ marginTop: spacing.sm }}>
            <H2>{form === 'create' ? '➕ Nouvelle ligue' : '🔑 Rejoindre une ligue'}</H2>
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
        </FadeIn>
      )}
    </Screen>
  );
}

/** Ce qui attend le manager dans cette ligue : compo à valider, enchères, messages. */
function LeagueAlerts({ l, unread }: { l: LeagueSummary; unread: boolean }) {
  const lines: { text: string; color: string }[] = [];
  if (l.status === 'mercato') {
    lines.push(
      l.pending_bids > 0
        ? { text: `🤫 ${plural(l.pending_bids, 'enchère secrète', 'enchères secrètes')} en cours (tour ${l.mercato_round})`, color: colors.gold }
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
  if (unread) lines.push({ text: '🍺 Nouveaux messages au Comptoir', color: colors.amberSoft });
  if (lines.length === 0) return null;
  return (
    <View style={{ marginTop: spacing.md, gap: 6 }}>
      {lines.map((x) => (
        <View key={x.text} style={{ backgroundColor: alpha(x.color, 0.12), borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 }}>
          <Text style={{ color: x.color, fontSize: 13, fontWeight: '700' }}>{x.text}</Text>
        </View>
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
    <Card strong>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={{ color: colors.accent, fontSize: 13, fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase', flex: 1 }}>⏰ Prochaine échéance</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Ouvrir le calendrier des journées" hitSlop={8} onPress={() => router.push(next ? `/calendrier?leagueId=${next.leagueId}` : '/calendrier')}>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: fs(14) }}>📅 Calendrier ›</Text>
        </Pressable>
      </Row>
      {next ? (
        <Pressable accessibilityRole="button" onPress={() => router.push(next.link as never)} style={{ marginTop: spacing.sm }}>
          <Text style={{ color: colors.text, fontSize: fs(32), fontWeight: '800', letterSpacing: -0.8, fontVariant: ['tabular-nums'], fontFamily: fonts.family }}>{countdown(nextAt! - now)}</Text>
          <Text style={{ color: colors.text, fontWeight: '700', fontSize: fs(14) }}>{typo(next.title)}</Text>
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
