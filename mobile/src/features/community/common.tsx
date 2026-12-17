// Briques partagées de la communauté : état « bientôt disponible », menu d'actions, champ de saisie de message.
import { type ReactNode } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';
import { Button, Card, Empty, haptic, P } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { colors, fonts, glass, radius, spacing } from '../../lib/theme';
import { Sheet } from '../ux';

/** Le serveur ne connaît pas encore cette route (404) : fonction pas encore déployée. */
export function isSoon(e: unknown): boolean {
  return e instanceof ApiError && e.status === 404;
}

export function SoonCard({ what }: { what: string }) {
  return (
    <Card>
      <Empty emoji="🛠️" title="Bientôt disponible" text={`${what} arrive avec la prochaine mise à jour du serveur. Repasse dans un moment !`} />
    </Card>
  );
}

export interface SheetAction {
  label: string;
  icon?: string;
  onPress: () => void;
  destructive?: boolean;
}

/** Menu d'actions (appui long sur un message, etc.). */
export function ActionSheet({
  visible,
  onClose,
  title,
  header,
  actions,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  header?: ReactNode;
  actions: SheetAction[];
}) {
  return (
    <Sheet visible={visible} onClose={onClose}>
      {title ? <Text style={{ color: colors.muted, fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8, marginBottom: spacing.sm }}>{title}</Text> : null}
      {header}
      <View style={{ borderRadius: radius.md, overflow: 'hidden', marginTop: spacing.sm }}>
        {actions.map((a, i) => (
          <Pressable
            key={a.label}
            accessibilityRole="button"
            onPress={() => {
              haptic();
              onClose();
              a.onPress();
            }}
            style={({ pressed }) => [
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.md,
                paddingVertical: 14,
                paddingHorizontal: spacing.md,
                backgroundColor: pressed ? 'rgba(255,240,220,0.12)' : 'rgba(255,240,220,0.05)',
                borderTopWidth: i ? 1 : 0,
                borderTopColor: colors.border,
              },
            ]}
          >
            <Text style={{ fontSize: 18, width: 24, textAlign: 'center' }}>{a.icon ?? '•'}</Text>
            <Text style={{ color: a.destructive ? '#fca5a5' : colors.text, fontSize: 16, fontWeight: '600', fontFamily: fonts.family }}>{a.label}</Text>
          </Pressable>
        ))}
      </View>
      <Button title="Annuler" variant="ghost" onPress={onClose} style={{ marginTop: spacing.md }} />
    </Sheet>
  );
}

/** Barre de saisie en verre avec bouton d'envoi rond. */
export function Composer({
  value,
  onChange,
  onSend,
  sending,
  placeholder,
  disabled,
  top,
  maxLength = 1000,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  sending?: boolean;
  placeholder: string;
  disabled?: boolean;
  top?: ReactNode;
  maxLength?: number;
}) {
  const can = !!value.trim() && !sending && !disabled;
  return (
    <View style={[glass(true), { borderRadius: 26, padding: 6, marginHorizontal: spacing.md, marginTop: spacing.sm }, Platform.OS !== 'web' && { backgroundColor: 'rgba(40,27,19,0.96)' }]}>
      {top}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={colors.faint}
          selectionColor={colors.accent}
          multiline
          editable={!disabled}
          maxLength={maxLength}
          accessibilityLabel={placeholder}
          onKeyPress={(e) => {
            // Sur PC : Entrée envoie, Maj+Entrée revient à la ligne.
            const ev = e.nativeEvent as { key: string; shiftKey?: boolean };
            if (Platform.OS === 'web' && ev.key === 'Enter' && !ev.shiftKey) {
              (e as unknown as { preventDefault?: () => void }).preventDefault?.();
              if (can) onSend();
            }
          }}
          style={[
            {
              flex: 1,
              color: colors.text,
              fontSize: 16,
              fontFamily: fonts.family,
              paddingHorizontal: 14,
              paddingVertical: 10,
              maxHeight: 120,
              minHeight: 42,
            },
            Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
          ]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Envoyer"
          disabled={!can}
          onPress={() => {
            haptic();
            onSend();
          }}
          style={({ pressed }) => ({
            width: 42,
            height: 42,
            borderRadius: 21,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: can ? colors.accent : 'rgba(255,240,220,0.08)',
            transform: [{ scale: pressed ? 0.9 : 1 }],
          })}
        >
          <Text style={{ color: can ? colors.onAccent : colors.faint, fontSize: 18, fontWeight: '900' }}>{sending ? '…' : '↑'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Ligne de séparation de jour dans un fil de discussion. */
export function DayPill({ label }: { label: string }) {
  return (
    <View style={{ alignItems: 'center', marginVertical: spacing.md }}>
      <View style={[glass(), { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }]}>
        <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'capitalize', fontFamily: fonts.family }}>{label}</Text>
      </View>
    </View>
  );
}

export function MutedNotice({ until }: { until: string }) {
  return (
    <P muted style={{ textAlign: 'center', marginHorizontal: spacing.lg }}>
      🤐 Tu es au coin jusqu’à {new Date(until).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.
    </P>
  );
}
