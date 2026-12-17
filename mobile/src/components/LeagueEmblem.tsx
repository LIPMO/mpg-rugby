// Blason d'une ligue : initiale sur un dégradé dont la teinte dépend du nom.
import { LinearGradient } from 'expo-linear-gradient';
import { Text } from 'react-native';
import { shade } from '../lib/theme';

export function LeagueEmblem({ name, size = 48 }: { name: string; size?: number }) {
  const tones = ['#f5a524', '#b4232c', '#1f6f4a', '#c2410c', '#a16207', '#0e7490'];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const c = tones[h % tones.length]!;
  return (
    <LinearGradient colors={[shade(c, 0.3), c]} style={{ width: size, height: size, borderRadius: size / 3, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' }}>
      <Text style={{ color: '#fff', fontWeight: '900', fontSize: size * 0.42 }}>{name.trim().charAt(0).toUpperCase() || '🏉'}</Text>
    </LinearGradient>
  );
}
