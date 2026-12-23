// Un jeu de comptoir : règles, partie en plein écran, score enregistré, classement.
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { type LayoutChangeEvent, Text, View } from 'react-native';
import { Backdrop, Button, Card, Empty, ErrorText, FadeIn, Loading, P, Row, Screen, SectionTitle, Segmented } from '../../components/ui';
import type { GameProps } from '../../features/games/engine';
import { GAME_INFO } from '../../features/games/info';
import { Quiz } from '../../features/games/Quiz';
import { Saucisson } from '../../features/games/Saucisson';
import { Transfo } from '../../features/games/Transfo';
import { Chip, ordinal, Ranking, useCountUp } from '../../features/play/common';
import { api } from '../../lib/api';
import { colors, fonts, fs, spacing, useDisplaySettings } from '../../lib/theme';
import type { GameId, GameRanking, GamesHub } from '../../lib/types-play';
import { useApi } from '../../lib/useApi';

const GAMES: Record<GameId, (p: GameProps) => React.ReactNode> = { transfo: Transfo, saucisson: Saucisson, quiz: Quiz };

type Saved = { best: number; record: boolean; ranking: GameRanking };

export default function GameScreen() {
  const { game } = useLocalSearchParams<{ game: string }>();
  if (!(game in GAMES)) {
    return (
      <Screen>
        <Empty emoji="🤷" title="Jeu inconnu" text="Celui-là n’est pas encore sur la table." />
      </Screen>
    );
  }
  return <Game id={game as GameId} />;
}

function Game({ id }: { id: GameId }) {
  useDisplaySettings();
  const info = GAME_INFO[id];
  const Play = GAMES[id];
  const hub = useApi<GamesHub>('/jeux');
  const [state, setState] = useState<'intro' | 'playing' | 'over'>('intro');
  const [score, setScore] = useState(0);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState(0);
  const [area, setArea] = useState<{ width: number; height: number } | null>(null);
  const started = useRef(0);
  const last = useRef<{ score: number; seconds: number } | null>(null);

  function start() {
    setSaved(null);
    setError(null);
    setRun((r) => r + 1);
    started.current = Date.now();
    setState('playing');
  }

  const send = useCallback(async () => {
    if (!last.current) return;
    setError(null);
    try {
      setSaved(await api<Saved>(`/jeux/${id}`, { method: 'POST', body: last.current }));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  const over = useCallback(
    (points: number) => {
      last.current = { score: points, seconds: Math.max(1, Math.round((Date.now() - started.current) / 1000)) };
      setScore(points);
      setState('over');
      void send();
    },
    [send],
  );

  if (state === 'playing') {
    return (
      <View style={{ flex: 1, backgroundColor: 'transparent' }}>
        <Backdrop />
        <Stack.Screen options={{ title: info.name }} />
        <View
          style={{ flex: 1, padding: spacing.md, alignItems: 'center' }}
          onLayout={(e: LayoutChangeEvent) => {
            const { width, height } = e.nativeEvent.layout;
            // Taille figée au départ : la partie ne saute pas si la barre du navigateur bouge.
            if (!area) setArea({ width: Math.round(Math.min(480, width - spacing.md * 2)), height: Math.round(Math.min(720, height - spacing.md * 2)) });
          }}
        >
          {area ? <Play key={run} width={area.width} height={area.height} onOver={over} /> : null}
        </View>
      </View>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: info.name }} />
      {state === 'intro' ? (
        <FadeIn>
          <Card strong style={{ alignItems: 'center' }}>
            <Text style={{ fontSize: 64 }}>{info.emoji}</Text>
            <Text style={{ color: colors.text, fontSize: fs(22), fontWeight: '900', letterSpacing: -0.4, textAlign: 'center', fontFamily: fonts.family }}>{info.tagline}</Text>
            <View style={{ alignSelf: 'stretch', marginVertical: spacing.md }}>
              {info.rules.map((r) => (
                <Row key={r} style={{ alignItems: 'flex-start', marginBottom: 6 }}>
                  <Text style={{ color: colors.accent, fontWeight: '900' }}>•</Text>
                  <Text style={{ flex: 1, color: colors.muted, fontSize: fs(14), lineHeight: 20 }}>{r}</Text>
                </Row>
              ))}
            </View>
            {hub.data?.games[id].best != null ? <P style={{ color: colors.amberSoft, fontWeight: '800' }}>Ton record : {hub.data.games[id].best}</P> : null}
            <Button title="Jouer" onPress={start} style={{ alignSelf: 'stretch' }} />
          </Card>
        </FadeIn>
      ) : (
        <Result id={id} score={score} saved={saved} error={error} onRetry={send} onReplay={start} />
      )}
      <GameBoard id={id} fresh={saved?.ranking ?? null} />
    </Screen>
  );
}

function Result({ id, score, saved, error, onRetry, onReplay }: { id: GameId; score: number; saved: Saved | null; error: string | null; onRetry: () => void; onReplay: () => void }) {
  const info = GAME_INFO[id];
  const shown = useCountUp(score);
  const record = saved?.record && score > 0;
  return (
    <FadeIn>
      <Card strong style={{ alignItems: 'center' }}>
        <Text style={{ fontSize: 48 }}>{record ? '🏆' : info.emoji}</Text>
        <Text accessibilityLabel={`${score} ${info.unit(score)}`} style={{ color: colors.text, fontSize: 60, lineHeight: 68, fontWeight: '900', letterSpacing: -2, fontVariant: ['tabular-nums'], fontFamily: fonts.family }}>
          {shown}
        </Text>
        <Text style={{ color: colors.muted, fontSize: fs(14) }}>{info.unit(score)}</Text>
        <Text style={{ color: record ? colors.success : colors.muted, fontWeight: '800', fontSize: fs(15), marginVertical: spacing.sm, textAlign: 'center' }}>
          {error ? '' : !saved ? 'On note ton score…' : record ? 'Nouveau record personnel !' : score === 0 ? 'C’était l’échauffement. On la refait ?' : `Ton record : ${saved.best}`}
          {score > 0 && saved?.ranking.me ? ` · ${ordinal(saved.ranking.me.rank)} cette semaine` : ''}
        </Text>
        <ErrorText>{error}</ErrorText>
        {error ? <Button title="Renvoyer mon score" variant="secondary" small onPress={onRetry} /> : null}
        <Row style={{ alignSelf: 'stretch' }}>
          <Button title="🔁 Rejouer" onPress={onReplay} style={{ flex: 1 }} />
          <Button title="Autres jeux" variant="secondary" onPress={() => (router.canGoBack() ? router.back() : router.replace('/jeux'))} />
        </Row>
      </Card>
    </FadeIn>
  );
}

function GameBoard({ id, fresh }: { id: GameId; fresh: GameRanking | null }) {
  const [period, setPeriod] = useState<'semaine' | 'toujours'>('semaine');
  const [friends, setFriends] = useState(false);
  const { data, error, loading, setData } = useApi<GameRanking>(`/jeux/${id}?period=${period}&amis=${friends ? 1 : 0}`);
  // Le classement renvoyé avec mon score est plus récent que celui déjà affiché.
  const [seen, setSeen] = useState<GameRanking | null>(null);
  if (fresh !== seen) {
    setSeen(fresh);
    if (fresh && period === 'semaine' && !friends) setData(fresh);
  }
  return (
    <>
      <SectionTitle right={<Chip label="🤝 Mes potes" on={friends} onPress={() => setFriends(!friends)} />}>Classement</SectionTitle>
      <Segmented<'semaine' | 'toujours'>
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'semaine', label: 'Cette semaine' },
          { value: 'toujours', label: 'De tous les temps' },
        ]}
      />
      <View style={{ height: spacing.md }} />
      <ErrorText>{error}</ErrorText>
      {!data && loading ? <Loading /> : null}
      {data ? <Ranking rows={data.rows} me={data.me} total={data.total} value={(r) => r.score} empty={friends ? 'Aucun de tes potes n’a encore joué. Montre-leur l’exemple !' : 'La première place t’attend.'} /> : null}
    </>
  );
}
