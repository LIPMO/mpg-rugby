// Vue « terrain » de la compo : pelouse dessinée en code, un jeton (tête) par joueur, rangé par ligne.
import { Pressable, Text, View } from 'react-native';
import { SLOT_NAMES } from '../../lib/rules';
import { colors, radius, spacing } from '../../lib/theme';
import type { RosterPlayer } from '../../lib/types';

// Du haut (ligne médiane, les avants) vers le bas (notre en-but, l'arrière).
const PITCH_ROWS: number[][] = [
  [1, 2, 3],
  [4, 5],
  [6, 8, 7],
  [9],
  [10, 12],
  [11, 13, 14],
  [15],
];
const BENCH = [16, 17, 18, 19, 20, 21, 22, 23];

// Couleur stable par club (pas les vraies couleurs officielles : juste de quoi distinguer les clubs).
const CLUB_PALETTE = ['#2563eb', '#dc2626', '#16a34a', '#9333ea', '#ea580c', '#0891b2', '#ca8a04', '#db2777', '#4f46e5', '#059669', '#b91c1c', '#7c3aed', '#0d9488', '#c2410c'];
export function clubColor(club: string) {
  let h = 0;
  for (const ch of club) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CLUB_PALETTE[h % CLUB_PALETTE.length];
}

function initials(p: RosterPlayer) {
  return `${p.first_name.charAt(0)}${p.last_name.charAt(0)}`.toUpperCase();
}

type Props = {
  slots: Record<string, number | null>;
  byId: Map<number, RosterPlayer>;
  locked: boolean;
  onPick: (slot: number) => void;
  /** Mode « échanger » : numéro sélectionné (surligné en jaune). */
  selectedSlot?: number | null;
  /** Mode « échanger » : numéros où le joueur sélectionné peut aller (surlignés en bleu), les autres sont estompés. */
  targetSlots?: Set<number> | null;
  /** Joueurs marqués indisponibles (pastille rouge). */
  flaggedIds?: Set<number>;
};

type TokenProps = {
  slot: number;
  player?: RosterPlayer;
  locked: boolean;
  onPick: (s: number) => void;
  size?: number;
  selected?: boolean;
  target?: boolean;
  dimmed?: boolean;
  flagged?: boolean;
};

function Token({ slot, player, locked, onPick, size = 50, selected, target, dimmed, flagged }: TokenProps) {
  const bg = player ? clubColor(player.club) : 'transparent';
  const ring = selected ? colors.gold : target ? colors.accent : null;
  const label = player ? `N°${slot} ${player.first_name} ${player.last_name}` : `N°${slot} ${SLOT_NAMES[slot] ?? 'Remplaçant'} : choisir un joueur`;
  return (
    <Pressable
      disabled={locked}
      onPress={() => onPick(slot)}
      accessibilityRole="button"
      accessibilityLabel={`${label}${flagged ? ' (indisponible)' : ''}${selected ? ' — sélectionné pour un échange' : ''}`}
      accessibilityState={{ selected: !!selected }}
      style={({ pressed }) => ({ width: 78, alignItems: 'center', opacity: pressed ? 0.7 : dimmed ? 0.4 : 1 })}
    >
      <View
        style={{
          padding: 3,
          borderRadius: size / 2 + 5,
          borderWidth: 2,
          borderColor: ring ?? 'transparent',
          backgroundColor: selected ? '#eab30833' : target ? '#38bdf826' : 'transparent',
        }}
      >
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: bg,
          borderWidth: 2,
          borderStyle: player ? 'solid' : 'dashed',
          borderColor: player ? '#ffffff' : '#ffffffaa',
          alignItems: 'center',
          justifyContent: 'center',
          shadowColor: '#000',
          shadowOpacity: player ? 0.35 : 0,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 2 },
          elevation: player ? 3 : 0,
        }}
      >
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: player ? size * 0.34 : size * 0.45 }}>{player ? initials(player) : '+'}</Text>
        <View
          style={{
            position: 'absolute',
            right: -6,
            bottom: -4,
            minWidth: 22,
            height: 22,
            borderRadius: 11,
            paddingHorizontal: 3,
            backgroundColor: slot <= 15 ? colors.accent : colors.cardAlt,
            borderWidth: 2,
            borderColor: colors.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: slot <= 15 ? colors.bg : colors.text, fontSize: 11, fontWeight: '900' }}>{slot}</Text>
        </View>
        {flagged ? (
          <View
            style={{
              position: 'absolute',
              left: -6,
              top: -4,
              width: 20,
              height: 20,
              borderRadius: 10,
              backgroundColor: colors.danger,
              borderWidth: 2,
              borderColor: colors.bg,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '900' }}>!</Text>
          </View>
        ) : null}
      </View>
      </View>
      <Text numberOfLines={1} style={{ marginTop: 6, color: '#fff', fontSize: 11, fontWeight: '700', maxWidth: 76, textShadowColor: '#000c', textShadowRadius: 3 }}>
        {player ? player.last_name : SLOT_NAMES[slot] ?? 'Remplaçant'}
      </Text>
      {player ? (
        <Text numberOfLines={1} style={{ color: '#e2e8f0cc', fontSize: 9, maxWidth: 76, textShadowColor: '#000c', textShadowRadius: 3 }}>
          {player.club}
        </Text>
      ) : null}
    </Pressable>
  );
}

function Line({ top, dashed, thick }: { top: string; dashed?: boolean; thick?: boolean }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: top as `${number}%`,
        borderTopWidth: thick ? 3 : 2,
        borderStyle: dashed ? 'dashed' : 'solid',
        borderColor: '#ffffff55',
      }}
    />
  );
}

export function RugbyPitch({ slots, byId, locked, onPick, selectedSlot = null, targetSlots = null, flaggedIds }: Props) {
  const playerAt = (slot: number) => {
    const id = slots[String(slot)];
    return id ? byId.get(id) : undefined;
  };
  const tokenProps = (slot: number) => {
    const player = playerAt(slot);
    return {
      slot,
      player,
      locked,
      onPick,
      selected: selectedSlot === slot,
      target: selectedSlot !== null && selectedSlot !== slot && !!targetSlots?.has(slot),
      dimmed: selectedSlot !== null && selectedSlot !== slot && !!targetSlots && !targetSlots.has(slot),
      flagged: !!player && !!flaggedIds?.has(player.id),
    };
  };
  return (
    <View>
      <View
        style={{
          borderRadius: radius.lg,
          overflow: 'hidden',
          backgroundColor: '#166534',
          borderWidth: 3,
          borderColor: '#ffffff66',
          paddingTop: spacing.lg,
          paddingBottom: 46,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
      >
        {/* Bandes de tonte */}
        {Array.from({ length: 10 }, (_, i) => (
          <View
            key={i}
            pointerEvents="none"
            style={{ position: 'absolute', left: 0, right: 0, top: `${i * 10}%`, height: '10%', backgroundColor: i % 2 ? '#15803d' : '#166534' }}
          />
        ))}
        {/* Tracés : médiane (haut), 10 m, 22 m, ligne d'essai, en-but */}
        <Line top="0%" thick />
        <Line top="14%" dashed />
        <Line top="53%" />
        <Line top="88%" thick />
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '88%', bottom: 0, backgroundColor: '#14532d' }} />
        {/* Poteaux en H dans l'en-but */}
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 8, left: '50%', marginLeft: -22, width: 44, height: 30 }}>
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: '#ffffffcc' }} />
          <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 3, backgroundColor: '#ffffffcc' }} />
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 9, height: 3, backgroundColor: '#ffffffcc' }} />
        </View>
        <Text pointerEvents="none" style={{ position: 'absolute', top: 4, alignSelf: 'center', color: '#ffffff88', fontSize: 10, fontWeight: '800', letterSpacing: 2 }}>
          ▲ VERS L’ADVERSAIRE ▲
        </Text>
        <Text pointerEvents="none" style={{ position: 'absolute', top: "51.5%", left: 8, color: '#ffffff77', fontSize: 10, fontWeight: '800' }}>22</Text>

        {PITCH_ROWS.map((row, i) => (
          <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-evenly', marginBottom: i === 2 ? spacing.lg : spacing.md }}>
            {row.map((slot) => (
              <Token key={slot} {...tokenProps(slot)} />
            ))}
          </View>
        ))}
      </View>

      <View style={{ marginTop: spacing.md, backgroundColor: colors.card, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.sm }}>
        <Text style={{ color: colors.accent, fontWeight: '800', marginLeft: spacing.xs, marginBottom: spacing.sm }}>🪑 Banc (remplaçants)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly', rowGap: spacing.md }}>
          {BENCH.map((slot) => (
            <Token key={slot} {...tokenProps(slot)} size={42} />
          ))}
        </View>
      </View>
    </View>
  );
}
