// 🧠 Le quiz du comptoir : soixante secondes de questions tirées des vrais effectifs du Top 14.
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PlayerAvatar } from '../../components/PlayerAvatar';
import { Button, ErrorText, haptic, Loading } from '../../components/ui';
import { alpha, colors, fonts, fs, glass, radius, spacing } from '../../lib/theme';
import type { QuizQuestion } from '../../lib/types-play';
import { useApi } from '../../lib/useApi';
import { type GameProps, useKeys } from './engine';

const SECONDS = 60;
const PENALTY = 3;

export function Quiz({ width: W, height: H, onOver }: GameProps) {
  const { data, error, reload } = useApi<{ questions: QuizQuestion[] }>('/jeux/quiz/questions');
  if (error) {
    return (
      <View style={{ width: W, minHeight: H, justifyContent: 'center' }}>
        <ErrorText>{error}</ErrorText>
        <Button title="Réessayer" variant="secondary" onPress={reload} />
      </View>
    );
  }
  if (!data) return <Loading label="Le patron prépare ses questions…" />;
  return <Round questions={data.questions} width={W} height={H} onOver={onOver} />;
}

function Round({ questions, width: W, height: H, onOver }: GameProps & { questions: QuizQuestion[] }) {
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [left, setLeft] = useState(SECONDS);
  const end = useRef<number | null>(null);
  const finished = useRef(false);
  const q = questions[i];

  useEffect(() => {
    end.current ??= Date.now() + SECONDS * 1000;
    const t = setInterval(() => {
      const s = Math.max(0, (end.current! - Date.now()) / 1000);
      setLeft(s);
      if (s <= 0 && !finished.current) {
        finished.current = true;
        clearInterval(t);
        onOver(score);
      }
    }, 100);
    return () => clearInterval(t);
  }, [onOver, score]);

  useEffect(() => {
    if (picked === null) return;
    const good = picked === q.answer;
    const t = setTimeout(
      () => {
        setPicked(null);
        if (i + 1 < questions.length) setI(i + 1);
        else if (!finished.current) {
          finished.current = true;
          onOver(score);
        }
      },
      good ? 420 : 1100,
    );
    return () => clearTimeout(t);
  }, [picked, q, i, questions.length, onOver, score]);

  function pick(n: number) {
    if (picked !== null || left <= 0) return;
    haptic();
    setPicked(n);
    if (n === q.answer) {
      setScore(score + 1);
      setStreak(streak + 1);
    } else {
      setStreak(0);
      end.current! -= PENALTY * 1000;
    }
  }
  useKeys(true, (key, down) => {
    const n = Number(key);
    if (!(n >= 1 && n <= 4)) return false;
    if (down) pick(n - 1);
    return true;
  });

  const urgent = left <= 10;
  return (
    <View style={{ width: W, minHeight: H }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.md }}>
        <Text style={{ color: colors.text, fontSize: 28, fontWeight: '900', fontFamily: fonts.family, fontVariant: ['tabular-nums'], minWidth: 44 }}>{score}</Text>
        <View style={{ flex: 1, height: 12, borderRadius: 6, backgroundColor: 'rgba(255,240,220,0.12)', overflow: 'hidden' }}>
          <View style={{ width: `${Math.min(100, (left / SECONDS) * 100)}%`, height: '100%', backgroundColor: urgent ? colors.danger : colors.accent, borderRadius: 6 }} />
        </View>
        <Text accessibilityLabel={`${Math.ceil(left)} secondes`} style={{ color: urgent ? colors.danger : colors.text, fontWeight: '900', fontSize: 20, minWidth: 34, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{Math.ceil(left)}</Text>
      </View>
      <View style={[glass(true), { borderRadius: radius.lg, padding: spacing.lg, alignItems: 'center', marginBottom: spacing.md }]}>
        <PlayerAvatar size={Math.min(150, H * 0.24)} photo={q.player.photo} name={q.player.name} club={q.kind === 'club' ? undefined : q.player.club} color={q.kind === 'club' ? '#6b4a2f' : undefined} borderWidth={3} borderColor="#fff7ea" />
        <Text style={{ color: colors.text, fontSize: fs(19), fontWeight: '800', textAlign: 'center', marginTop: spacing.md, fontFamily: fonts.family }}>{q.text}</Text>
        <Text style={{ color: streak > 1 ? colors.amberSoft : colors.faint, fontSize: fs(12.5), marginTop: 4 }}>{streak > 1 ? `🔥 ${streak} de suite` : `Question ${i + 1}`}</Text>
      </View>
      {q.choices.map((c, n) => {
        const right = picked !== null && n === q.answer;
        const wrong = picked === n && n !== q.answer;
        return (
          <Pressable
            key={`${i}-${n}`}
            accessibilityRole="button"
            accessibilityLabel={c}
            onPress={() => pick(n)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.md,
              borderRadius: radius.md,
              borderWidth: 2,
              borderColor: right ? '#4ade80' : wrong ? '#ef4444' : colors.border,
              backgroundColor: right ? alpha('#4ade80', 0.22) : wrong ? alpha('#ef4444', 0.22) : colors.card,
              paddingVertical: 13,
              paddingHorizontal: spacing.lg,
              marginBottom: spacing.sm,
              transform: [{ scale: pressed ? 0.98 : 1 }],
            })}
          >
            <Text style={{ color: colors.faint, fontWeight: '900', fontSize: fs(14) }}>{n + 1}</Text>
            <Text style={{ flex: 1, color: colors.text, fontSize: fs(16), fontWeight: '700' }}>{c}</Text>
            {right ? <Text style={{ fontSize: 18 }}>✅</Text> : wrong ? <Text style={{ color: '#ffb4a8', fontWeight: '800' }}>−{PENALTY} s</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
