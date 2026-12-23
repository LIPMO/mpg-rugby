// Vue « terrain » de la compo : pelouse dessinée en code, un jeton (tête) par joueur, rangé par ligne.
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, Text, View } from 'react-native';
import { PlayerAvatar } from '../../components/PlayerAvatar';
import { SLOT_NAMES } from '../../lib/rules';
import { alpha, colors, glass, radius, spacing } from '../../lib/theme';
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
  /** Petite ligne sous le nom (par défaut : le club). */
  detail?: (p: RosterPlayer) => string;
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
  detail?: string;
};

function Token({ slot, player, locked, onPick, size = 50, selected, target, dimmed, flagged, detail }: TokenProps) {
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
          backgroundColor: selected ? alpha(colors.gold, 0.22) : target ? alpha(colors.amber, 0.18) : 'transparent',
        }}
      >
      <PlayerAvatar
        size={size}
        photo={player?.photo}
        club={player?.club}
        name={player ? `${player.first_name} ${player.last_name}` : undefined}
        label={player ? undefined : '+'}
        labelSize={player ? size * 0.34 : size * 0.45}
        borderStyle={player ? 'solid' : 'dashed'}
        borderColor={player ? '#fff7ea' : 'rgba(255,247,234,0.6)'}
        style={{
          shadowColor: '#000',
          shadowOpacity: player ? 0.35 : 0,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 2 },
          elevation: player ? 3 : 0,
        }}
      >
        <View
          style={{
            position: 'absolute',
            right: -6,
            bottom: -4,
            minWidth: 22,
            height: 22,
            borderRadius: 11,
            paddingHorizontal: 3,
            backgroundColor: slot <= 15 ? colors.amber : '#3a2a1f',
            borderWidth: 2,
            borderColor: '#1a110c',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ color: slot <= 15 ? colors.onAccent : colors.text, fontSize: 11, fontWeight: '900' }}>{slot}</Text>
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
              borderColor: '#1a110c',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '900' }}>!</Text>
          </View>
        ) : null}
      </PlayerAvatar>
      </View>
      <Text numberOfLines={1} style={{ marginTop: 6, color: '#fff', fontSize: 11, fontWeight: '700', maxWidth: 76, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3 }}>
        {player ? player.last_name : SLOT_NAMES[slot] ?? 'Remplaçant'}
      </Text>
      {player ? (
        <Text numberOfLines={1} style={{ color: 'rgba(255,247,234,0.85)', fontSize: 9.5, maxWidth: 78, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3 }}>
          {detail ?? player.club}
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
        borderColor: 'rgba(255,255,255,0.42)',
      }}
    />
  );
}

export function RugbyPitch({ slots, byId, locked, onPick, selectedSlot = null, targetSlots = null, flaggedIds, detail }: Props) {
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
      detail: player && detail ? detail(player) : undefined,
    };
  };
  return (
    <View>
      <View
        style={{
          borderRadius: radius.lg + 4,
          overflow: 'hidden',
          backgroundColor: '#1d6b40',
          borderWidth: 1,
          borderColor: 'rgba(255,247,234,0.22)',
          shadowColor: '#000',
          shadowOpacity: 0.45,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 10 },
          elevation: 8,
          paddingTop: spacing.lg,
          paddingBottom: 46,
          width: '100%',
          maxWidth: 560,
          alignSelf: 'center',
        }}
      >
        {/* Pelouse : dégradé + bandes de tonte + liseré intérieur */}
        <LinearGradient
          pointerEvents="none"
          colors={['#2a8a52', '#1f7444', '#185c37']}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        />
        {Array.from({ length: 10 }, (_, i) => (
          <View
            key={i}
            pointerEvents="none"
            style={{ position: 'absolute', left: 0, right: 0, top: `${i * 10}%`, height: '10%', backgroundColor: i % 2 ? 'rgba(255,255,255,0.045)' : 'transparent' }}
          />
        ))}
        <View
          pointerEvents="none"
          style={{ position: 'absolute', left: 10, right: 10, top: 0, bottom: 0, borderLeftWidth: 2, borderRightWidth: 2, borderColor: 'rgba(255,255,255,0.35)' }}
        />
        {/* Tracés : médiane (haut), 10 m, 22 m, ligne d'essai, en-but */}
        <Line top="0%" thick />
        <Line top="14%" dashed />
        <Line top="53%" />
        <Line top="88%" thick />
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: '88%', bottom: 0, backgroundColor: 'rgba(10,40,22,0.45)' }} />
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(255,236,200,0.16)', 'transparent']}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, height: '35%' }}
        />
        <LinearGradient
          pointerEvents="none"
          colors={['transparent', 'rgba(0,0,0,0.28)']}
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: '30%' }}
        />
        {/* Poteaux en H dans l'en-but */}
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 8, left: '50%', marginLeft: -22, width: 44, height: 30 }}>
          <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 3, backgroundColor: 'rgba(255,247,234,0.85)' }} />
          <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 3, backgroundColor: 'rgba(255,247,234,0.85)' }} />
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 9, height: 3, backgroundColor: 'rgba(255,247,234,0.85)' }} />
        </View>
        <Text pointerEvents="none" style={{ position: 'absolute', top: 4, alignSelf: 'center', color: 'rgba(255,247,234,0.6)', fontSize: 10, fontWeight: '800', letterSpacing: 2 }}>
          ▲ VERS L’ADVERSAIRE ▲
        </Text>
        <Text pointerEvents="none" style={{ position: 'absolute', top: '51.5%', left: 16, color: 'rgba(255,247,234,0.55)', fontSize: 10, fontWeight: '800' }}>22</Text>
        <Text pointerEvents="none" style={{ position: 'absolute', top: '12.5%', left: 16, color: 'rgba(255,247,234,0.45)', fontSize: 10, fontWeight: '800' }}>10</Text>

        {PITCH_ROWS.map((row, i) => (
          <View key={i} style={{ flexDirection: 'row', justifyContent: 'space-evenly', marginBottom: i === 2 ? spacing.lg : spacing.md }}>
            {row.map((slot) => (
              <Token key={slot} {...tokenProps(slot)} />
            ))}
          </View>
        ))}
      </View>

      <View style={[glass(true), { marginTop: spacing.md, borderRadius: radius.lg, padding: spacing.sm, overflow: 'hidden' }]}>
        <LinearGradient
          pointerEvents="none"
          colors={[alpha('#8a5a32', 0.35), 'transparent']}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 48 }}
        />
        <Text style={{ color: colors.amberSoft, fontWeight: '800', marginLeft: spacing.xs, marginBottom: spacing.sm, marginTop: 2 }}>🪑 Le banc · remplaçants</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly', rowGap: spacing.md }}>
          {BENCH.map((slot) => (
            <Token key={slot} {...tokenProps(slot)} size={42} />
          ))}
        </View>
      </View>
    </View>
  );
}
