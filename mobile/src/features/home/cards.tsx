// Cartes de l'accueil : mes duels en direct et le bandeau des matchs du week-end.
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Card, haptic } from '../../components/ui';
import { alpha, colors, fonts, fs, glass, radius, spacing } from '../../lib/theme';
import type { LiveDuel, PronoRound } from '../../lib/types-play';
import { useApi } from '../../lib/useApi';
import { usePolling, useReloadOnFocus } from '../../lib/usePolling';
import { plural } from '../play/common';
import { ClubCrest, hour } from '../top14/common';

/** Mes duels du week-end pendant les matchs : score provisoire, rafraîchi tout seul. */
export function LiveDuels() {
  const { data, reload } = useApi<{ duels: LiveDuel[] }>('/live');
  const duels = data?.duels ?? [];
  useReloadOnFocus(() => void reload());
  usePolling(() => void reload(), duels.length ? 30_000 : 90_000);
  return duels.map((d) => {
    const me = d[d.mine];
    const them = d[d.mine === 'home' ? 'away' : 'home'];
    const gap = me.score - them.score;
    return (
      <Card
        key={d.fixtureId}
        strong
        onPress={() => router.push(`/match/${d.leagueId}/${d.fixtureId}`)}
        accessibilityLabel={`Duel en direct, ${me.team} ${me.score}, ${them.team} ${them.score}`}
        style={{ borderColor: alpha('#ef4444', 0.5) }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm }}>
          <Text style={{ color: '#ff8a80', fontSize: fs(12.5), fontWeight: '900', letterSpacing: 0.6 }}>● EN DIRECT · J{d.gameweek}</Text>
          <Text numberOfLines={1} style={{ color: colors.muted, fontSize: fs(12.5), flexShrink: 1, marginLeft: spacing.sm }}>
            {d.league}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Side name={me.team} waiting={me.waiting} />
          <Text style={{ color: colors.text, fontSize: 34, lineHeight: 40, fontWeight: '900', letterSpacing: -1, paddingHorizontal: spacing.sm, fontVariant: ['tabular-nums'], fontFamily: fonts.family }}>
            {me.score}
            <Text style={{ color: colors.faint }}> – </Text>
            {them.score}
          </Text>
          <Side name={them.team} waiting={them.waiting} right />
        </View>
        <Text style={{ color: gap > 0 ? colors.success : gap < 0 ? colors.warning : colors.muted, textAlign: 'center', fontWeight: '800', fontSize: fs(13), marginTop: spacing.sm }}>
          {gap > 0 ? 'Tu mènes !' : gap < 0 ? 'Tu es mené, rien n’est fini' : 'Tout est encore possible'}
          <Text style={{ color: colors.muted, fontWeight: '600' }}>
            {' '}
            · {d.finished}/{d.total} matchs joués
          </Text>
        </Text>
      </Card>
    );
  });
}

function Side({ name, waiting, right }: { name: string; waiting: number; right?: boolean }) {
  return (
    <View style={{ flex: 1, minWidth: 0, alignItems: right ? 'flex-end' : 'flex-start' }}>
      <Text numberOfLines={2} style={{ color: colors.text, fontWeight: '800', fontSize: fs(15), textAlign: right ? 'right' : 'left' }}>
        {name}
      </Text>
      <Text style={{ color: colors.muted, fontSize: fs(12) }}>{waiting ? `⏳ ${waiting} à jouer` : 'tous ont joué'}</Text>
    </View>
  );
}

/** La journée de Top 14 en bandeau défilant : affiches, horaires, scores. */
export function RoundTicker({ round }: { round: PronoRound }) {
  const missing = round.matches.filter((m) => m.open && !m.prono).length;
  const open = round.matches.some((m) => m.open);
  return (
    <View style={{ marginBottom: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: spacing.sm }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Top 14, ${round.label}`} hitSlop={8} onPress={() => router.push(`/top14?round=${round.number}`)}>
          <Text style={{ color: colors.text, fontSize: fs(18), fontWeight: '800', letterSpacing: -0.3, fontFamily: fonts.family }}>🏟️ Top 14 · {round.label}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/pronos')}>
          <Text style={{ color: colors.accent, fontWeight: '700', fontSize: fs(13.5) }}>{missing ? `${plural(missing, 'prono')} à faire ›` : open ? 'Mes pronos ✓' : `${plural(round.points, 'point')} ›`}</Text>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingRight: spacing.md }}>
        {round.matches.map((m) => {
          const live = m.status === 'live';
          const done = m.home.score !== null && m.away.score !== null;
          return (
            <Pressable
              key={m.id}
              accessibilityRole="button"
              accessibilityLabel={`${m.home.club} contre ${m.away.club}`}
              onPress={() => {
                haptic();
                router.push(`/top14/match/${m.id}`);
              }}
              style={({ pressed }) => [glass(), { width: 138, borderRadius: radius.md, paddingVertical: spacing.md, paddingHorizontal: spacing.sm, alignItems: 'center', borderColor: live ? alpha('#ef4444', 0.6) : colors.border, opacity: pressed ? 0.75 : 1 }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <ClubCrest club={m.home.club} size={38} />
                <Text style={{ color: colors.text, fontWeight: '900', fontSize: fs(done ? 15 : 12), fontVariant: ['tabular-nums'] }}>{done ? `${m.home.score}-${m.away.score}` : 'vs'}</Text>
                <ClubCrest club={m.away.club} size={38} />
              </View>
              <Text style={{ color: live ? '#ff8a80' : colors.muted, fontSize: fs(12), fontWeight: '700', marginTop: 7 }}>
                {live ? '● En cours' : m.status === 'postponed' ? 'Reporté' : done ? 'Terminé' : !m.kickoff ? 'À venir' : m.provisional ? `vers le ${new Date(m.kickoff).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` : `${new Date(m.kickoff).toLocaleDateString('fr-FR', { weekday: 'short' })} ${hour(m.kickoff)}`}
              </Text>
              <Text numberOfLines={1} style={{ color: m.prono ? colors.amberSoft : colors.faint, fontSize: fs(11.5), marginTop: 2 }}>
                {m.prono ? `🔮 ${m.prono.home}-${m.prono.away}${m.prono.points !== null ? ` · +${m.prono.points}` : ''}` : m.open ? 'Pas de prono' : ' '}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
