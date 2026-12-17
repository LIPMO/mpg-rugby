// Face-à-face : bilan V/N/D et derniers résultats contre un adversaire (compo + feuille de match).
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Card } from '../../components/ui';
import { colors, radius, spacing } from '../../lib/theme';
import type { HeadToHead } from '../../lib/types-matchs';

const RESULT_COLOR = { V: colors.success, N: colors.muted, D: colors.danger } as const;

export function HeadToHeadCard({ h2h, leagueId, title }: { h2h: HeadToHead; leagueId: number | string; title?: string }) {
  const played = h2h.matches.length;
  return (
    <Card style={{ padding: spacing.md }}>
      <Text style={{ color: colors.accent, fontWeight: '800', marginBottom: spacing.xs }}>{title ?? `🆚 Face-à-face contre ${h2h.opponent}`}</Text>
      {played === 0 ? (
        <Text style={{ color: colors.muted }}>Première confrontation : tout reste à écrire !</Text>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.sm }}>
            <Stat label="Victoires" value={h2h.wins} color={colors.success} />
            <Stat label="Nuls" value={h2h.draws} color={colors.muted} />
            <Stat label="Défaites" value={h2h.losses} color={colors.danger} />
          </View>
          <Text style={{ color: colors.faint, fontSize: 12, marginBottom: spacing.xs }}>Du point de vue de {h2h.team} :</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {h2h.matches.slice(0, 6).map((m) => (
              <Pressable
                key={m.fixture_id}
                onPress={() => router.push(`/match/${leagueId}/${m.fixture_id}`)}
                accessibilityRole="button"
                accessibilityLabel={`Journée ${m.round} : ${m.result === 'V' ? 'victoire' : m.result === 'D' ? 'défaite' : 'nul'} ${m.for} à ${m.against}`}
                style={{ borderWidth: 1, borderColor: RESULT_COLOR[m.result], borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 4 }}
              >
                <Text style={{ color: RESULT_COLOR[m.result], fontWeight: '800', fontSize: 12 }}>
                  {m.result} {m.for}-{m.against}
                </Text>
                <Text style={{ color: colors.faint, fontSize: 10 }}>J{m.round}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </Card>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={{ alignItems: 'center', minWidth: 64 }}>
      <Text style={{ color, fontSize: 22, fontWeight: '900' }}>{value}</Text>
      <Text style={{ color: colors.muted, fontSize: 11 }}>{label}</Text>
    </View>
  );
}
