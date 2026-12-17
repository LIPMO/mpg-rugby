// Écusson d'équipe : un emoji sur un blason bicolore. Réutilisable (classement, Comptoir, profil…).
import { Text, View, type ViewStyle } from 'react-native';
import type { TeamIdentity } from '../lib/types-social';
import { useApi } from '../lib/useApi';

export const BADGE_EMOJIS = ['🏉', '🐻', '🦁', '🐗', '🐂', '🦅', '🐺', '🐓', '🦈', '🐉', '⚡', '🔥', '🍺', '👑', '⚓', '🏔️', '🌊', '🍇', '🛡️', '💀'];
export const BADGE_COLORS = ['#dc2626', '#f97316', '#eab308', '#22c55e', '#0ea5e9', '#2563eb', '#7c3aed', '#db2777', '#ffffff', '#000000', '#64748b', '#92400e'];

const FALLBACK: [string, string][] = [
  ['#2563eb', '#ffffff'],
  ['#dc2626', '#000000'],
  ['#22c55e', '#ffffff'],
  ['#7c3aed', '#eab308'],
  ['#f97316', '#000000'],
  ['#0ea5e9', '#0f172a'],
  ['#db2777', '#ffffff'],
  ['#eab308', '#000000'],
];

/** Couleurs par défaut stables, déduites du nom d'équipe (tant que le manager n'a rien choisi). */
function fallbackColors(name: string): [string, string] {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return FALLBACK[h % FALLBACK.length];
}

export interface BadgeLook {
  team_name?: string | null;
  badge_emoji?: string | null;
  badge_color1?: string | null;
  badge_color2?: string | null;
}

export function TeamBadge({ team, size = 32, style }: { team: BadgeLook; size?: number; style?: ViewStyle }) {
  const [d1, d2] = fallbackColors(team.team_name ?? '?');
  const c1 = team.badge_color1 ?? d1;
  const c2 = team.badge_color2 ?? d2;
  return (
    <View
      accessibilityLabel={`Écusson de ${team.team_name ?? 'l’équipe'}`}
      style={[
        {
          width: size,
          height: size,
          borderRadius: size * 0.3,
          borderBottomLeftRadius: size / 2,
          borderBottomRightRadius: size / 2,
          overflow: 'hidden',
          flexDirection: 'row',
          borderWidth: Math.max(1, size / 24),
          borderColor: '#f1f5f9aa',
        },
        style,
      ]}
    >
      <View style={{ flex: 1, backgroundColor: c1 }} />
      <View style={{ flex: 1, backgroundColor: c2 }} />
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: size * 0.5, lineHeight: size * 0.62, textAlign: 'center' }}>{team.badge_emoji ?? '🏉'}</Text>
      </View>
    </View>
  );
}

/** Écussons de toutes les équipes d'une ligue, indexés par member_id. */
export function useTeamIdentities(leagueId: number | null) {
  const res = useApi<TeamIdentity[]>(leagueId ? `/leagues/${leagueId}/identities` : null);
  const byMember = new Map((res.data ?? []).map((t) => [t.member_id, t]));
  return { ...res, byMember };
}
