// 🔮 Pronos : les scores du prochain week-end de Top 14, contre ses potes et tout le comptoir.
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Button, Card, Empty, ErrorText, FadeIn, haptic, IconButton, Loading, P, Row, Screen, SectionTitle, Segmented } from '../components/ui';
import { Chip, plural, Ranking } from '../features/play/common';
import { byDay, ClubCrest, hour, RoundPicker, statusOf } from '../features/top14/common';
import { HelpButton } from '../features/ux';
import { api } from '../lib/api';
import { clubShort } from '../lib/clubs';
import { alpha, colors, fonts, fs, radius, spacing, useDisplaySettings } from '../lib/theme';
import type { PronoMatch, PronoRanking, PronoRound, TableRow, Top14 } from '../lib/types-play';
import { useApi } from '../lib/useApi';
import { usePolling } from '../lib/usePolling';

type Tab = 'pronos' | 'classement';
type Draft = Record<number, { home: string; away: string }>;

/** Scores remplis d'un geste, du plus net pour l'équipe à domicile au plus net pour l'extérieur. */
const QUICK: { home: number; away: number }[] = [
  { home: 31, away: 14 },
  { home: 24, away: 20 },
  { home: 20, away: 20 },
  { home: 20, away: 24 },
  { home: 14, away: 31 },
];

/** Score probable d'après l'attaque et la défense des deux clubs depuis le début de la saison. */
function guess(home?: TableRow, away?: TableRow): { home: number; away: number } {
  if (!home?.played || !away?.played) return { home: 24, away: 20 };
  const avg = (a: number, b: number) => (a + b) / 2;
  const real = (n: number) => ([1, 2, 4].includes(n) ? 3 : n); // 1, 2 et 4 n'existent pas au rugby
  const h = real(Math.max(3, Math.round(avg(home.pointsFor / home.played, away.pointsAgainst / away.played) + 3)));
  const a = real(Math.max(3, Math.round(avg(away.pointsFor / away.played, home.pointsAgainst / home.played) - 3)));
  return { home: h, away: a };
}

const draftOf = (r: PronoRound): Draft => Object.fromEntries(r.matches.filter((m) => m.open && m.prono).map((m) => [m.id, { home: String(m.prono!.home), away: String(m.prono!.away) }]));

export default function PronosScreen() {
  useDisplaySettings();
  const params = useLocalSearchParams<{ round?: string; onglet?: string }>();
  const hub = useApi<Top14>('/top14');
  const [tab, setTab] = useState<Tab>(params.onglet === 'classement' ? 'classement' : 'pronos');
  const [picked, setPicked] = useState<number | null>(Number(params.round) || null);
  const round = useApi<PronoRound>(`/pronos${picked ? `?round=${picked}` : ''}`);
  const [draft, setDraft] = useState<Draft>({});
  const [synced, setSynced] = useState<PronoRound | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Nouvelle journée (ou pronos enregistrés) : la saisie repart de ce que dit le serveur.
  if (round.data !== synced) {
    const same = !!synced && !!round.data && synced.number === round.data.number;
    setSynced(round.data);
    if (round.data) setDraft((d) => (same ? { ...draftOf(round.data!), ...d } : draftOf(round.data!)));
  }

  const r = round.data && (!picked || round.data.number === picked) ? round.data : null;
  const live = r?.matches.some((m) => m.status === 'live' || (!m.open && m.status === 'scheduled')) ?? false;
  usePolling(() => void round.reload(), 60_000, live);

  const open = r?.matches.filter((m) => m.open) ?? [];
  const complete = (m: PronoMatch) => !!draft[m.id]?.home && !!draft[m.id]?.away;
  const changed = open.filter((m) => complete(m) && (String(m.prono?.home ?? '') !== draft[m.id].home || String(m.prono?.away ?? '') !== draft[m.id].away));
  const missing = open.filter((m) => !complete(m));

  function edit(id: number, v: { home: string; away: string }) {
    setSaved(false);
    setDraft((d) => ({ ...d, [id]: v }));
  }

  function fillRest() {
    haptic();
    setSaved(false);
    const table = new Map(hub.data?.table.map((t) => [t.club, t]) ?? []);
    setDraft((d) => {
      const next = { ...d };
      for (const m of missing) {
        const g = guess(table.get(m.home.club), table.get(m.away.club));
        next[m.id] = { home: String(g.home), away: String(g.away) };
      }
      return next;
    });
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await api('/pronos', { method: 'PUT', body: { pronos: changed.map((m) => ({ matchId: m.id, home: Number(draft[m.id].home), away: Number(draft[m.id].away) })) } });
      setSaved(true);
      await round.reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      refreshing={round.loading && !!r}
      onRefresh={() => {
        void round.reload();
        void hub.reload();
      }}
    >
      <Stack.Screen options={{ headerRight: () => <HelpButton screen="pronos" /> }} />
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pronos', label: '🔮 Mes pronos' },
          { value: 'classement', label: '🏆 Classement' },
        ]}
      />
      <View style={{ height: spacing.md }} />
      <ErrorText>{round.error ?? error}</ErrorText>
      {tab === 'classement' ? <RankingTab round={r?.number ?? hub.data?.current ?? null} /> : null}
      {tab === 'pronos' ? (
        <>
          {hub.data?.available && (r ?? picked) ? <RoundPicker rounds={hub.data.rounds} value={r?.number ?? picked!} onChange={setPicked} /> : null}
          {!r && round.loading ? <Loading /> : null}
          {r ? (
            <FadeIn>
              <Summary round={r} open={open.length} missing={missing.length} />
              {missing.length > 1 ? <Button title={`✨ Remplir les ${missing.length} restants pour moi`} variant="secondary" small onPress={fillRest} style={{ marginBottom: spacing.md, alignSelf: 'flex-start' }} /> : null}
              {byDay(r.matches).map((g) => (
                <View key={g.day}>
                  <SectionTitle>{g.day}</SectionTitle>
                  {g.matches.map((m) =>
                    m.open ? <OpenMatch key={m.id} m={m} value={draft[m.id]} onChange={(v) => edit(m.id, v)} /> : <ClosedMatch key={m.id} m={m} />,
                  )}
                </View>
              ))}
              {open.length ? (
                <>
                  <Button
                    title={changed.length ? `Valider ${plural(changed.length, 'prono')}` : missing.length === open.length ? 'Choisis au moins un score' : 'Pronos enregistrés ✓'}
                    variant={changed.length ? 'primary' : 'secondary'}
                    disabled={!changed.length}
                    loading={saving}
                    onPress={save}
                  />
                  {saved && !changed.length ? <P style={{ color: colors.success, textAlign: 'center', fontWeight: '700' }}>C’est noté au comptoir. Tu peux changer d’avis jusqu’au coup d’envoi.</P> : null}
                </>
              ) : null}
              <P muted style={{ fontSize: fs(12.5), marginTop: spacing.sm }}>
                Bon vainqueur : {r.scale.result} pts · écart à {r.scale.marginGap} points près : +{r.scale.margin} · score exact : +{r.scale.exact}. Pour la gloire, sans argent.
              </P>
            </FadeIn>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function Summary({ round, open, missing }: { round: PronoRound; open: number; missing: number }) {
  const played = round.matches.filter((m) => m.prono?.points != null);
  const title = open ? (missing ? `${plural(missing, 'match', 'matchs')} à pronostiquer` : 'Tous tes pronos sont posés 👌') : played.length ? `${plural(round.points, 'point')} sur cette journée` : 'Journée commencée';
  return (
    <Card strong style={{ paddingVertical: spacing.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.accent, fontSize: fs(12.5), fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' }}>{round.label}</Text>
          <Text style={{ color: colors.text, fontSize: fs(19), fontWeight: '800', letterSpacing: -0.3, marginTop: 2, fontFamily: fonts.family }}>{title}</Text>
          {open && played.length ? <Text style={{ color: colors.muted, fontSize: fs(13) }}>{plural(round.points, 'point')} déjà marqués</Text> : null}
        </View>
        <Text style={{ fontSize: 34 }}>{open ? '🔮' : round.points ? '🎉' : '🏉'}</Text>
      </Row>
    </Card>
  );
}

function OpenMatch({ m, value, onChange }: { m: PronoMatch; value?: { home: string; away: string }; onChange: (v: { home: string; away: string }) => void }) {
  const v = value ?? { home: '', away: '' };
  const h = clubShort(m.home.club);
  const a = clubShort(m.away.club);
  const labels = [`${h} ++`, `${h} +`, 'Nul', `${a} +`, `${a} ++`];
  const spoken = [`Large victoire de ${m.home.club}`, `Courte victoire de ${m.home.club}`, 'Match nul', `Courte victoire de ${m.away.club}`, `Large victoire de ${m.away.club}`];
  return (
    <Card style={{ paddingVertical: spacing.md, borderColor: m.prono ? alpha('#4ade80', 0.45) : undefined }}>
      <Row style={{ justifyContent: 'space-between', marginBottom: spacing.sm }}>
        <Text style={{ color: colors.amberSoft, fontWeight: '800', fontSize: fs(13.5) }}>{m.kickoff ? hour(m.kickoff) : 'Horaire à venir'}</Text>
        {m.prono ? <Text style={{ color: colors.success, fontSize: fs(12.5), fontWeight: '700' }}>posé ✓</Text> : null}
      </Row>
      <ScoreLine club={m.home.club} hint="domicile" value={v.home} onChange={(home) => onChange({ home, away: v.away })} />
      <ScoreLine club={m.away.club} hint="extérieur" value={v.away} onChange={(away) => onChange({ home: v.home, away })} />
      <View style={{ flexDirection: 'row', gap: 6, marginTop: spacing.sm }}>
        {QUICK.map((q, i) => (
          <Chip key={labels[i]} fill label={labels[i]} accessibilityLabel={spoken[i]} on={v.home === String(q.home) && v.away === String(q.away)} onPress={() => onChange({ home: String(q.home), away: String(q.away) })} />
        ))}
      </View>
      <Crowd m={m} />
    </Card>
  );
}

function ScoreLine({ club, hint, value, onChange }: { club: string; hint: string; value: string; onChange: (v: string) => void }) {
  const n = value === '' ? null : Number(value);
  const step = (d: number) => onChange(String(Math.min(120, Math.max(0, (n ?? 20) + d))));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 4 }}>
      <ClubCrest club={club} size={34} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '700', fontSize: fs(14.5), letterSpacing: -0.2, fontFamily: fonts.family }}>{club}</Text>
        <Text style={{ color: colors.faint, fontSize: fs(11.5) }}>{hint}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <IconButton label={`Un point de moins pour ${club}`} onPress={() => step(-1)}>−</IconButton>
        <TextInput
          value={value}
          onChangeText={(t) => onChange(t.replace(/[^0-9]/g, '').slice(0, 3))}
          keyboardType="number-pad"
          inputMode="numeric"
          selectTextOnFocus
          maxLength={3}
          placeholder="–"
          placeholderTextColor={colors.faint}
          accessibilityLabel={`Score de ${club}`}
          style={{ width: 50, textAlign: 'center', color: colors.text, fontSize: 21, fontWeight: '900', paddingVertical: 7, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.field }}
        />
        <IconButton label={`Un point de plus pour ${club}`} onPress={() => step(1)}>+</IconButton>
      </View>
    </View>
  );
}

function ClosedMatch({ m }: { m: PronoMatch }) {
  const known = m.home.score !== null && m.away.score !== null;
  const st = statusOf(m.status === 'scheduled' ? { ...m, status: 'live' } : m);
  const p = m.prono;
  const tone = p?.points ? colors.success : p?.points === 0 ? colors.danger : colors.muted;
  const line = (club: string, score: number | null, mine: number | undefined, win: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 4 }}>
      <ClubCrest club={club} size={30} />
      <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontWeight: win ? '900' : '600', fontSize: fs(15) }}>{club}</Text>
      <Text style={{ width: 48, textAlign: 'center', color: colors.muted, fontSize: fs(15), fontWeight: '700' }}>{mine ?? '–'}</Text>
      <Text style={{ width: 44, textAlign: 'right', color: colors.text, fontSize: fs(19), fontWeight: '900', fontVariant: ['tabular-nums'] }}>{score ?? '–'}</Text>
    </View>
  );
  return (
    <Card style={{ paddingVertical: spacing.md }}>
      <Row style={{ marginBottom: 2 }}>
        <Text style={{ flex: 1, color: st.color, fontWeight: '800', fontSize: fs(12.5) }}>{st.label}</Text>
        <Text style={{ width: 48, textAlign: 'center', color: colors.faint, fontSize: fs(11) }}>toi</Text>
        <Text style={{ width: 44, textAlign: 'right', color: colors.faint, fontSize: fs(11) }}>score</Text>
      </Row>
      {line(m.home.club, m.home.score, p?.home, known && m.home.score! > m.away.score!)}
      {line(m.away.club, m.away.score, p?.away, known && m.away.score! > m.home.score!)}
      <Text style={{ color: tone, fontWeight: '800', fontSize: fs(13.5), marginTop: spacing.xs }}>
        {!p ? 'Pas de prono sur ce match' : p.points === null ? 'En attente du score final…' : p.points ? `+${plural(p.points, 'point')} 🎯` : 'Raté, 0 point'}
      </Text>
      <Crowd m={m} />
      {m.friends.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.sm }}>
          {m.friends.map((f) => (
            <View key={f.userId} style={{ borderRadius: 999, backgroundColor: 'rgba(255,240,220,0.07)', paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text style={{ color: colors.muted, fontSize: fs(12) }}>
                {f.username} <Text style={{ color: colors.text, fontWeight: '800' }}>{f.home}-{f.away}</Text>
                {f.points ? <Text style={{ color: colors.success, fontWeight: '800' }}> +{f.points}</Text> : null}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

/** Tendance de tous les pronos, visible une fois le sien posé ou le match commencé. */
function Crowd({ m }: { m: PronoMatch }) {
  const c = m.crowd;
  if (!c?.total) return null;
  const seg = (pct: number, color: string) => (pct ? <View style={{ width: `${pct}%`, backgroundColor: color }} /> : null);
  return (
    <View accessible accessibilityLabel={`Tendance : ${m.home.club} ${c.home} %, nul ${c.draw} %, ${m.away.club} ${c.away} %`} style={{ marginTop: spacing.md }}>
      <View style={{ flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.border }}>
        {seg(c.home, colors.accent)}
        {seg(c.draw, colors.faint)}
        {seg(c.away, '#7dd3fc')}
      </View>
      <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={{ color: colors.amberSoft, fontSize: fs(12), fontWeight: '700' }}>{c.home} % {clubShort(m.home.club)}</Text>
        <Text style={{ color: colors.faint, fontSize: fs(12) }}>
          {c.draw ? `${c.draw} % nul · ` : ''}
          {plural(c.total, 'prono')}
        </Text>
        <Text style={{ color: '#7dd3fc', fontSize: fs(12), fontWeight: '700' }}>{clubShort(m.away.club)} {c.away} %</Text>
      </Row>
    </View>
  );
}

function RankingTab({ round }: { round: number | null }) {
  const [scope, setScope] = useState('tous');
  const [period, setPeriod] = useState<'saison' | 'journee'>('saison');
  const ranking = useApi<PronoRanking>(`/pronos/classement?scope=${scope}${period === 'journee' && round ? `&round=${round}` : ''}`);
  const d = ranking.data;
  return (
    <>
      <Segmented<string>
        value={scope}
        onChange={setScope}
        options={[{ value: 'tous', label: '🍻 Tout le bar' }, { value: 'amis', label: '🤝 Mes potes' }, ...(d?.leagues ?? []).map((l) => ({ value: String(l.id), label: l.name }))]}
      />
      <View style={{ flexDirection: 'row', gap: 6, marginVertical: spacing.md }}>
        <Chip label="Toute la saison" on={period === 'saison'} onPress={() => setPeriod('saison')} />
        {round ? <Chip label={`Journée ${round}`} on={period === 'journee'} onPress={() => setPeriod('journee')} /> : null}
      </View>
      <ErrorText>{ranking.error}</ErrorText>
      {!d && ranking.loading ? <Loading /> : null}
      {d ? (
        <Ranking
          rows={d.rows}
          me={d.me}
          total={d.total}
          value={(r) => r.points}
          unit="pts"
          detail={(r) => `${r.good}/${r.played} bons vainqueurs${r.exact ? ` · ${plural(r.exact, 'score exact', 'scores exacts')}` : ''}`}
          empty="Pose tes pronos : le classement se remplit dès les premiers résultats."
        />
      ) : null}
      {!d && !ranking.loading && !ranking.error ? <Empty emoji="🔮" title="Rien à classer" /> : null}
    </>
  );
}
