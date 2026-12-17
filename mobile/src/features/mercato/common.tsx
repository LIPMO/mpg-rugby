// Petits éléments partagés par les écrans du mercato.
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ratingColor } from '../../lib/rules';
import { colors, radius, spacing } from '../../lib/theme';

/** Pastille colorée avec une note (ou « — »). */
export function RatingChip({ rating, small }: { rating: number | null; small?: boolean }) {
  return (
    <View
      style={{
        backgroundColor: rating == null ? colors.cardAlt : ratingColor(rating),
        borderRadius: radius.sm,
        paddingHorizontal: small ? 4 : 6,
        paddingVertical: small ? 1 : 2,
        minWidth: small ? 28 : 34,
        alignItems: 'center',
      }}
    >
      <Text style={{ color: rating == null ? colors.faint : colors.bg, fontWeight: '800', fontSize: small ? 11 : 12 }}>
        {rating == null ? '—' : rating.toFixed(1)}
      </Text>
    </View>
  );
}

/** Les 3 dernières notes (de la plus ancienne à la plus récente, lecture de gauche à droite). */
export function LastRatings({ ratings }: { ratings: { gameweek: number; rating: number }[] }) {
  if (ratings.length === 0) return <Text style={{ color: colors.faint, fontSize: 11 }}>pas encore noté</Text>;
  return (
    <View style={{ flexDirection: 'row', gap: 3 }} accessibilityLabel={`Dernières notes : ${ratings.map((r) => r.rating.toFixed(1)).join(', ')}`}>
      {[...ratings].reverse().map((r) => (
        <RatingChip key={r.gameweek} rating={r.rating} small />
      ))}
    </View>
  );
}

/** Bouton étoile de la liste de souhaits. */
export function StarButton({ active, onPress, name }: { active: boolean; onPress: () => void; name: string }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={active ? `Retirer ${name} de ma liste de souhaits` : `Ajouter ${name} à ma liste de souhaits`}
      accessibilityState={{ selected: active }}
      style={{ paddingHorizontal: spacing.xs, paddingVertical: 2 }}
    >
      <Text style={{ fontSize: 20, color: active ? colors.gold : colors.faint }}>{active ? '★' : '☆'}</Text>
    </Pressable>
  );
}

/** Petit bouton rond avec une icône (et un libellé accessible obligatoire). */
export function IconButton({ icon, label, onPress, active }: { icon: string; label: string; onPress: () => void; active?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: active ? colors.accent : colors.cardAlt,
        borderWidth: 1,
        borderColor: active ? colors.accent : colors.border,
      }}
    >
      <Text style={{ fontSize: 15, color: active ? colors.bg : colors.text }}>{icon}</Text>
    </Pressable>
  );
}

/** Pastille sélectionnable (filtres, choix de joueurs). */
export function Chip({ label, selected, onPress, accessibilityLabel }: { label: ReactNode; selected: boolean; onPress: () => void; accessibilityLabel?: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel}
      style={{
        paddingHorizontal: spacing.md,
        paddingVertical: 6,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: selected ? colors.accent : colors.border,
        backgroundColor: selected ? colors.accent : colors.card,
      }}
    >
      <Text style={{ color: selected ? colors.bg : colors.text, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

export function Stat({ label, value, color = colors.text }: { label: string; value: number | string; color?: string }) {
  return (
    <View style={{ alignItems: 'center', flex: 1 }}>
      <Text style={{ color, fontSize: 20, fontWeight: '800' }}>{value}</Text>
      <Text style={{ color: colors.muted, fontSize: 11, textAlign: 'center' }}>{label}</Text>
    </View>
  );
}

export function formatDay(iso: string) {
  return new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}
