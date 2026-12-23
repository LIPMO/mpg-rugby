// Feuille d'une équipe : qui a joué, ses essais, sa note, ses points. Sert aux ligues, au direct et aux duels.
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { PlayerAvatar } from '../../components/PlayerAvatar';
import { Card } from '../../components/ui';
import { CARD_INFO, dec, ratingColor, SLOT_NAMES } from '../../lib/rules';
import { alpha, colors, fonts, fs, radius, spacing } from '../../lib/theme';
import type { PlayerLine, TeamResult } from '../../lib/types';

export const openPlayer = (id: number, leagueId?: string | number) => router.push(leagueId ? `/player/${leagueId}/${id}` : `/top14/joueur/${id}`);

/** « Titulaire absent », « a remplacé… » : ce qui explique la ligne. */
function note(p: PlayerLine) {
  if (p.waiting) return 'son match n’est pas fini';
  if (p.substitute) return p.replacedReason === 'absent' ? 'pour un absent' : 'pour une mauvaise note';
  if (!p.playerId) return 'poste vide';
  return p.played ? null : 'n’a pas joué';
}

export function PlayerLines({ players, leagueId, starSlot }: { players: PlayerLine[]; leagueId?: string | number; starSlot?: number | null }) {
  return players.map((p) => {
    const extra = note(p);
    const star = p.slot === starSlot;
    return (
      <Pressable
        key={p.slot}
        disabled={!p.playerId}
        accessibilityRole={p.playerId ? 'button' : undefined}
        accessibilityLabel={`${p.slot}, ${p.name}${p.rating !== null ? `, note ${p.rating}` : ''}, ${p.points} points`}
        onPress={() => openPlayer(p.playerId!, leagueId)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingVertical: 6,
          paddingHorizontal: 4,
          borderTopWidth: 1,
          borderColor: colors.border,
          borderRadius: star ? radius.sm : 0,
          backgroundColor: star ? alpha(colors.gold, 0.13) : 'transparent',
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Text style={{ width: 20, color: colors.muted, fontWeight: '800', fontSize: fs(12.5), textAlign: 'right' }}>{p.slot}</Text>
        <PlayerAvatar size={34} photo={p.photo} name={p.playerId ? p.name : undefined} club={p.club ?? undefined} color={p.playerId ? undefined : 'transparent'} label={p.playerId ? undefined : '–'} borderColor={p.playerId ? '#fff7ea' : colors.border} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: p.played || p.waiting ? colors.text : colors.faint, fontWeight: '600', fontSize: fs(14) }}>
            {p.substitute ? '🔄 ' : ''}
            {p.name}
            {p.cartonOrange ? ' 🟧' : ''}
            {star ? ' ⭐' : ''}
          </Text>
          <Text numberOfLines={1} style={{ color: colors.faint, fontSize: fs(11) }}>
            {SLOT_NAMES[p.slot] ?? 'Remplaçant'}
            {extra ? ` · ${extra}` : ''}
          </Text>
        </View>
        <Text style={{ fontSize: 12 }}>
          {'🏉'.repeat(p.realTries)}
          {p.virtualTry ? '✨' : ''}
        </Text>
        {p.waiting ? (
          <Text style={{ width: 38, textAlign: 'center' }}>⏳</Text>
        ) : (
          <View style={{ width: 38, borderRadius: 9, paddingVertical: 3, alignItems: 'center', backgroundColor: p.rating === null ? 'transparent' : alpha(ratingColor(p.rating), 0.18) }}>
            <Text style={{ fontWeight: '800', color: ratingColor(p.rating), fontSize: fs(13) }}>{p.rating === null ? '–' : dec(p.rating)}</Text>
          </View>
        )}
        <Text style={{ width: 34, textAlign: 'right', color: p.points ? colors.gold : colors.faint, fontWeight: '900', fontSize: fs(14) }}>
          {p.points}
          {p.doubled ? <Text style={{ fontSize: 9 }}>×2</Text> : null}
        </Text>
      </Pressable>
    );
  });
}

export function TeamSheet({ title, team, leagueId, starSlot, bonuses }: { title: string; team: TeamResult; leagueId?: string | number; starSlot?: number | null; bonuses?: string[] }) {
  return (
    <Card style={{ padding: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: fs(18), fontWeight: '800', letterSpacing: -0.3, fontFamily: fonts.family }}>{title}</Text>
        <Text style={{ color: colors.gold, fontWeight: '900', fontSize: 24, fontVariant: ['tabular-nums'] }}>{team.score}</Text>
      </View>
      <Text style={{ color: colors.muted, fontSize: fs(12.5), lineHeight: 18, marginBottom: spacing.sm }}>
        {team.cardCancelled ? '↩️ Carte annulée (la même en face)' : team.cardPlayed ? `${CARD_INFO[team.cardPlayed].emoji} ${CARD_INFO[team.cardPlayed].name}` : 'Aucune carte'} · défense avants {dec(team.defenseAverage.AV)} / trois-quarts{' '}
        {dec(team.defenseAverage.TQ)}
        {bonuses?.length ? ` · ${bonuses.join(', ')}` : ''}
      </Text>
      <PlayerLines players={team.players} leagueId={leagueId} starSlot={starSlot} />
    </Card>
  );
}

export function SheetLegend({ league }: { league?: boolean }) {
  return (
    <Text style={{ color: colors.faint, fontSize: fs(11.5), lineHeight: 17, marginBottom: spacing.md }}>
      🏉 essai réel · ✨ essai virtuel (note ≥ 7,5 et au-dessus de la défense adverse) · 🔄 remplaçant entré tout seul · 🟧 carton orange · ×2 chistera{league ? ' · ⭐ homme du match' : ''}. Notes estimées par le jeu d’après les vrais scores.
    </Text>
  );
}
