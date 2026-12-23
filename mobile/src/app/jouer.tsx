// 🎮 Jouer : tout ce qui se joue tout de suite, seul ou contre les autres.
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, FadeIn, haptic, Row, Screen, SectionTitle } from '../components/ui';
import { GAME_IDS, GAME_INFO } from '../features/games/info';
import { ordinal, PlayCard, plural } from '../features/play/common';
import { OpenLeagues, QuickLeague } from '../features/play/leagues';
import { longDay } from '../features/top14/common';
import { HelpButton } from '../features/ux';
import { alpha, colors, fonts, fs, glass, radius, spacing, useDisplaySettings } from '../lib/theme';
import type { DuelHub, GamesHub, PronoRound } from '../lib/types-play';
import { useApi } from '../lib/useApi';
import { useReloadOnFocus } from '../lib/usePolling';

export default function Play() {
  useDisplaySettings();
  const duels = useApi<DuelHub>('/duels');
  const pronos = useApi<PronoRound>('/pronos');
  const games = useApi<GamesHub>('/jeux');
  const [quick, setQuick] = useState(false);
  const reload = () => {
    void duels.reload();
    void pronos.reload();
    void games.reload();
  };
  useReloadOnFocus(reload);

  const d = duels.data;
  const p = pronos.data;
  const open = p?.matches.filter((m) => m.open) ?? [];
  const missing = open.filter((m) => !m.prono).length;

  return (
    <Screen refreshing={duels.loading && !!d} onRefresh={reload} title="Jouer" subtitle="Sans attendre le week-end" right={<HelpButton screen="play" inline />}>
      <FadeIn>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Duel express : compose un quinze et joue tout de suite"
          onPress={() => {
            haptic();
            router.push(d?.pending ? `/duel/${d.pending}` : '/duel');
          }}
          style={({ pressed }) => ({ borderRadius: radius.lg, overflow: 'hidden', marginBottom: spacing.md, borderWidth: 1, borderColor: alpha(colors.accent, 0.4), transform: [{ scale: pressed ? 0.985 : 1 }] })}
        >
          <LinearGradient colors={['#8f1a22', '#5c1a14', '#2a1810']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: spacing.lg }}>
            <Text style={{ position: 'absolute', right: 8, top: 0, fontSize: 92, opacity: 0.2 }}>⚔️</Text>
            <Text style={{ color: colors.amberSoft, fontSize: fs(12.5), fontWeight: '800', letterSpacing: 0.8, textTransform: 'uppercase' }}>Duel express</Text>
            <Text style={{ color: '#fff', fontSize: fs(25), lineHeight: 31, fontWeight: '900', letterSpacing: -0.6, marginTop: 4, maxWidth: 420, fontFamily: fonts.family }}>Compose ton XV et joue le match dans la minute</Text>
            <Text style={{ color: 'rgba(255,240,220,0.8)', fontSize: fs(13.5), marginTop: 6, lineHeight: 19 }}>
              {d?.pending
                ? 'Ton adversaire t’attend déjà sur le terrain.'
                : d?.me.played
                  ? `${plural(d.me.wins, 'victoire')} ce mois-ci${d.me.rank && d.me.points ? ` · ${ordinal(d.me.rank)} au classement` : ''}${d.me.streak > 1 ? ` · 🔥 ${d.me.streak} de suite` : ''}`
                  : 'Trente joueurs, une journée mystère, et le film du match.'}
            </Text>
            <View style={{ alignSelf: 'flex-start', marginTop: spacing.md, backgroundColor: '#fff7ea', borderRadius: 999, paddingHorizontal: 18, paddingVertical: 10 }}>
              <Text style={{ color: '#5c1a14', fontWeight: '900', fontSize: fs(15) }}>{d?.pending ? 'Reprendre mon duel' : 'Trouver un adversaire'}</Text>
            </View>
          </LinearGradient>
        </Pressable>
      </FadeIn>

      <FadeIn delay={50}>
        <PlayCard
          icon="🔮"
          title={p ? `Pronos · ${p.label}` : 'Pronos'}
          text={
            !p
              ? 'Devine les scores du Top 14.'
              : open.length
                ? missing
                  ? `${plural(missing, 'match', 'matchs')} à pronostiquer avant ${longDay(p.kickoff)}`
                  : 'Tous tes pronos sont posés, tu peux les changer jusqu’au coup d’envoi.'
                : `Matchs en cours ou joués · ${plural(p.points, 'point')} pour toi`
          }
          badge={missing && open.length ? <Count n={missing} /> : null}
          onPress={() => router.push('/pronos')}
        />
      </FadeIn>
      <FadeIn delay={80}>
        <PlayCard icon="🏟️" title="Top 14" text="Résultats, classement, clubs et joueurs de la vraie saison." onPress={() => router.push('/top14')} />
      </FadeIn>

      <FadeIn delay={110}>
        <SectionTitle right={<SeeAll label="Classements" onPress={() => router.push('/jeux')} />}>🍻 Jeux de comptoir</SectionTitle>
        <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md }}>
          {GAME_IDS.map((id) => {
            const g = GAME_INFO[id];
            const s = games.data?.games[id];
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={`${g.name}. ${s?.best != null ? `Ton record : ${s.best}` : g.tagline}`}
                onPress={() => {
                  haptic();
                  router.push(`/jeux/${id}`);
                }}
                style={({ pressed }) => [glass(), { flex: 1, alignItems: 'center', borderRadius: radius.lg, paddingVertical: spacing.md, paddingHorizontal: 6, transform: [{ scale: pressed ? 0.97 : 1 }] }]}
              >
                <Text style={{ fontSize: 34 }}>{g.emoji}</Text>
                <Text numberOfLines={1} style={{ color: colors.text, fontSize: fs(14.5), fontWeight: '800', marginTop: 6, fontFamily: fonts.family }}>{g.short}</Text>
                <Text numberOfLines={1} style={{ color: s?.best != null ? colors.amberSoft : colors.muted, fontSize: fs(12), marginTop: 2 }}>
                  {s?.best != null ? `${s.best}${s.rank ? ` · ${ordinal(s.rank)}` : ''}` : 'à toi de jouer'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </FadeIn>

      <FadeIn delay={140}>
        <SectionTitle>🏆 Une ligue tout de suite</SectionTitle>
        {quick ? (
          <QuickLeague onCancel={() => setQuick(false)} />
        ) : (
          <PlayCard icon="⚡" title="Partie express" text="Une ligue complète en dix secondes, contre 1, 3, 5 ou 7 adversaires." onPress={() => setQuick(true)} />
        )}
        <Row style={{ marginBottom: spacing.sm, marginTop: spacing.xs }}>
          <Text style={{ flex: 1, color: colors.muted, fontSize: fs(13), fontWeight: '800', letterSpacing: 0.6, textTransform: 'uppercase' }}>Ligues ouvertes à tous</Text>
        </Row>
        <OpenLeagues limit={5} />
        <Button title="🔑 J’ai un code d’invitation" variant="ghost" onPress={() => router.push('/rejoindre')} />
      </FadeIn>
    </Screen>
  );
}

function Count({ n }: { n: number }) {
  return (
    <View style={{ minWidth: 28, height: 28, borderRadius: 14, paddingHorizontal: 8, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#1c120d', fontWeight: '900', fontSize: fs(14) }}>{n}</Text>
    </View>
  );
}

function SeeAll({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress}>
      <Text style={{ color: colors.accent, fontWeight: '700', fontSize: fs(13.5) }}>{label} ›</Text>
    </Pressable>
  );
}
