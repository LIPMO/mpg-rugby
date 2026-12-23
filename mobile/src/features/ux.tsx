// Briques de l'expérience de l'appli : bandeau hors-ligne, bouton d'aide « ? », icônes d'en-tête,
// cloche des notifications, QR code et fenêtre d'invitation, application des réglages d'affichage.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import qrcodeGenerator from 'qrcode-generator';
import { type ReactNode, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { Button, H2, haptic, P, Row, styles as uiStyles } from '../components/ui';
import { notify } from '../lib/dialog';
import { HELP, type HelpScreen } from '../lib/help';
import { colors, type DisplaySettings, fs, glass, LARGE_TEXT_SCALE, onDisplayApply, radius, spacing, useDisplaySettings } from '../lib/theme';
import { offlineLabel } from '../lib/useApi';

// ---------------------------------------------------------------------------
// Réglages d'affichage appliqués à toute l'appli
// ---------------------------------------------------------------------------

/** Styles de texte communs (components/ui) dont la taille suit le réglage « grand texte » (Android). */
const SCALED_TEXT_STYLES = ['p', 'h1', 'h2', 'label', 'input', 'buttonText', 'badgeText', 'segmentText', 'errorText'] as const;
const baseSizes = new Map<string, { fontSize?: number; lineHeight?: number }>();

function applyDisplay(s: DisplaySettings) {
  const scale = s.textSize === 'large' ? LARGE_TEXT_SCALE : 1;
  if (Platform.OS === 'web') {
    // Sur le web, les styles sont compilés en CSS : on agrandit toute la page.
    if (typeof document !== 'undefined') {
      (document.documentElement.style as CSSStyleDeclaration & { zoom: string }).zoom = scale === 1 ? '' : String(scale);
      document.documentElement.classList.toggle('bremus-reduce-motion', s.reduceMotion);
      if (!document.getElementById('bremus-reduce-motion')) {
        const style = document.createElement('style');
        style.id = 'bremus-reduce-motion';
        style.textContent = '.bremus-reduce-motion *, .bremus-reduce-motion *::before, .bremus-reduce-motion *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }';
        document.head.appendChild(style);
      }
    }
    return;
  }
  // Sur Android, StyleSheet.create renvoie des objets simples : on ajuste les tailles des styles communs.
  const all = uiStyles as unknown as Record<string, { fontSize?: number; lineHeight?: number }>;
  for (const key of SCALED_TEXT_STYLES) {
    const st = all[key];
    if (!st) continue;
    if (!baseSizes.has(key)) baseSizes.set(key, { fontSize: st.fontSize, lineHeight: st.lineHeight });
    const base = baseSizes.get(key)!;
    try {
      if (base.fontSize) st.fontSize = Math.round(base.fontSize * scale);
      if (base.lineHeight) st.lineHeight = Math.round(base.lineHeight * scale);
    } catch {
      // style figé : tant pis, le reste de l'appli suit quand même
    }
  }
}

let installed = false;
/** À appeler une fois au démarrage (après loadDisplaySettings) : applique les réglages d'affichage partout. */
export function installDisplaySettings() {
  if (installed) return;
  installed = true;
  onDisplayApply(applyDisplay);
}

// ---------------------------------------------------------------------------
// Bandeau hors-ligne
// ---------------------------------------------------------------------------

export function OfflineBanner({ since }: { since: string | null | undefined }) {
  if (!since) return null;
  return (
    <View
      accessibilityRole="alert"
      style={{ backgroundColor: 'rgba(251,191,36,0.12)', borderColor: 'rgba(251,191,36,0.45)', borderWidth: 1, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md }}
    >
      <Text style={{ color: colors.amberSoft, fontSize: fs(13), fontWeight: '700' }}>📡 {offlineLabel(since)}</Text>
      <Text style={{ color: colors.muted, fontSize: fs(12) }}>Tire vers le bas pour réessayer quand tu as du réseau.</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Icônes d'en-tête, aide « ? », cloche
// ---------------------------------------------------------------------------

/** Sur le web, la barre de titre colle ses boutons au bord de l'écran. */
const HEADER_EDGE = Platform.OS === 'web' ? { marginRight: 12 } : null;

export function HeaderIcon({ label, onPress, children, badge }: { label: string; onPress: () => void; children: ReactNode; badge?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={() => {
        haptic();
        onPress();
      }}
      style={({ pressed }) => [
        { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginHorizontal: 2 },
        glass(true),
        pressed && { transform: [{ scale: 0.92 }] },
      ]}
    >
      <Text style={{ color: colors.text, fontSize: 17 }}>{children}</Text>
      {badge ? (
        <View
          style={{
            position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.saucisson,
            alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4,
          }}
        >
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{badge > 99 ? '99+' : badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Fenêtre modale sobre (sans animation si « réduire les animations » est activé). */
export function Sheet({ visible, onClose, children }: { visible: boolean; onClose: () => void; children: ReactNode }) {
  const { reduceMotion } = useDisplaySettings();
  return (
    <Modal visible={visible} transparent animationType={reduceMotion ? 'none' : 'fade'} onRequestClose={onClose}>
      <Pressable accessibilityLabel="Fermer" onPress={onClose} style={[{ flex: 1, backgroundColor: 'rgba(10,6,4,0.62)', justifyContent: 'center', padding: spacing.lg }, Platform.OS === 'web' && ({ backdropFilter: 'blur(6px)' } as object)]}>
        <Pressable
          onPress={() => undefined}
          style={[
            glass(true),
            {
              backgroundColor: Platform.OS === 'web' ? 'rgba(40,27,19,0.82)' : '#24170f',
              borderRadius: radius.lg,
              maxHeight: '90%',
              width: '100%',
              maxWidth: 520,
              alignSelf: 'center',
            },
          ]}
        >
          <ScrollView contentContainerStyle={{ padding: spacing.lg }}>{children}</ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Aide « ❔ » de l'écran. `inline` : posée dans la page et non dans la barre de titre. */
export function HelpButton({ screen, inline }: { screen: HelpScreen; inline?: boolean }) {
  const [open, setOpen] = useState(false);
  const help = HELP[screen];
  return (
    <View style={inline ? null : HEADER_EDGE}>
      <HeaderIcon label={`Aide : ${help.title}`} onPress={() => setOpen(true)}>
        ❔
      </HeaderIcon>
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <H2>❔ {help.title}</H2>
        {help.points.map((p) => (
          <P key={p}>• {p}</P>
        ))}
        <Button title="J’ai compris 👍" onPress={() => setOpen(false)} />
      </Sheet>
    </View>
  );
}

export function NotificationBell({ unread }: { unread: number }) {
  return (
    <HeaderIcon label={unread ? `Notifications, ${unread} non lue(s)` : 'Notifications'} badge={unread} onPress={() => router.push('/notifications')}>
      🔔
    </HeaderIcon>
  );
}

// ---------------------------------------------------------------------------
// QR code (dessiné avec des View : pas besoin de bibliothèque SVG)
// ---------------------------------------------------------------------------

export function QrCode({ value, size = 220 }: { value: string; size?: number }) {
  const rows = useMemo(() => {
    const qr = qrcodeGenerator(0, 'M');
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    // Chaque ligne est découpée en segments noirs consécutifs (beaucoup moins de View qu'un carré par module).
    const out: { start: number; len: number }[][] = [];
    for (let r = 0; r < n; r++) {
      const segs: { start: number; len: number }[] = [];
      let c = 0;
      while (c < n) {
        if (qr.isDark(r, c)) {
          const start = c;
          while (c < n && qr.isDark(r, c)) c++;
          segs.push({ start, len: c - start });
        } else c++;
      }
      out.push(segs);
    }
    return { n, out };
  }, [value]);
  const margin = 4;
  const cell = Math.max(1, Math.floor(size / (rows.n + margin * 2)));
  const total = cell * (rows.n + margin * 2);
  return (
    <View accessibilityRole="image" accessibilityLabel="QR code d’invitation" style={{ width: total, height: total, backgroundColor: '#fff', padding: cell * margin, alignSelf: 'center', borderRadius: radius.sm }}>
      {rows.out.map((segs, r) => (
        <View key={r} style={{ height: cell, width: cell * rows.n }}>
          {segs.map((s) => (
            <View key={s.start} style={{ position: 'absolute', left: s.start * cell, width: s.len * cell, height: cell, backgroundColor: '#000' }} />
          ))}
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Invitation par lien + QR code
// ---------------------------------------------------------------------------

export function inviteLink(serverUrl: string, code: string): string {
  return `${serverUrl.replace(/\/+$/, '')}/jouer/rejoindre?code=${encodeURIComponent(code)}`;
}

export const PENDING_INVITE_KEY = 'bremus.pendingInvite';

export async function savePendingInvite(code: string | null) {
  if (code) await AsyncStorage.setItem(PENDING_INVITE_KEY, code);
  else await AsyncStorage.removeItem(PENDING_INVITE_KEY);
}

export async function getPendingInvite(): Promise<string | null> {
  return AsyncStorage.getItem(PENDING_INVITE_KEY).catch(() => null);
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // presse-papiers refusé
  }
  return false;
}

export function InviteSheet({ visible, onClose, leagueName, code, serverUrl }: { visible: boolean; onClose: () => void; leagueName: string; code: string; serverUrl: string }) {
  const link = inviteLink(serverUrl, code);
  const message = `Rejoins ma ligue « ${leagueName} » sur Mon Brémus 🏉 !\n👉 ${link}\n(ou code d’invitation : ${code})`;

  async function share() {
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && !('share' in navigator)) {
        if (await copyText(message)) return notify('Lien copié 📋', 'Colle-le dans ta conversation de groupe !');
        return notify('Lien d’invitation', link);
      }
      await Share.share({ message, url: link });
    } catch {
      if (await copyText(message)) notify('Lien copié 📋', 'Colle-le dans ta conversation de groupe !');
      else notify('Lien d’invitation', link);
    }
  }

  return (
    <Sheet visible={visible} onClose={onClose}>
      <H2>📨 Inviter des potes</H2>
      <P muted>Fais scanner ce QR code, ou envoie le lien : le code sera déjà rempli.</P>
      <View style={{ marginVertical: spacing.md }}>
        <QrCode value={link} />
      </View>
      <Text style={{ color: colors.muted, textAlign: 'center' }}>Code d’invitation</Text>
      <Text selectable style={{ color: colors.gold, fontSize: 30, fontWeight: '900', letterSpacing: 6, textAlign: 'center', marginBottom: spacing.sm }}>
        {code}
      </Text>
      <Text selectable style={{ color: colors.accent, fontSize: fs(12), textAlign: 'center', marginBottom: spacing.md }}>
        {link}
      </Text>
      <Row style={{ flexWrap: 'wrap' }}>
        <Button title="📤 Partager" onPress={share} style={{ flex: 1 }} />
        {Platform.OS === 'web' ? (
          <Button
            title="📋 Copier"
            variant="secondary"
            onPress={async () => {
              const ok = await copyText(link);
              notify(ok ? 'Lien copié 📋' : 'Lien d’invitation', ok ? undefined : link);
            }}
            style={{ flex: 1 }}
          />
        ) : null}
      </Row>
      <Button title="Fermer" variant="ghost" onPress={onClose} />
    </Sheet>
  );
}

/** Bouton d'en-tête « Inviter » pour l'écran de la ligue. */
export function InviteButton({ leagueName, code, serverUrl }: { leagueName: string; code: string; serverUrl: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <HeaderIcon label="Inviter des potes (lien et QR code)" onPress={() => setOpen(true)}>
        📨
      </HeaderIcon>
      <InviteSheet visible={open} onClose={() => setOpen(false)} leagueName={leagueName} code={code} serverUrl={serverUrl} />
    </>
  );
}
