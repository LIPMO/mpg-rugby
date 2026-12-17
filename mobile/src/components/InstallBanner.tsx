// Web uniquement : propose d'installer Mon Brémus (PC, Chromebook, Android sans APK…).
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text } from 'react-native';
import { canInstall, isStandalone, onInstallAvailable, promptInstall } from '../lib/pwa';
import { colors, radius, spacing } from '../lib/theme';

export function InstallBanner() {
  const [available, setAvailable] = useState(() => Platform.OS === 'web' && !isStandalone() && canInstall());
  useEffect(() => {
    if (Platform.OS !== 'web' || isStandalone()) return;
    return onInstallAvailable(setAvailable);
  }, []);
  if (!available) return null;
  return (
    <Pressable
      onPress={() => void promptInstall()}
      style={{ backgroundColor: 'rgba(245,165,36,0.1)', borderColor: 'rgba(245,165,36,0.45)', borderWidth: 1, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md }}
    >
      <Text style={{ color: colors.accent, fontWeight: '700' }}>📲 Installer Mon Brémus</Text>
      <Text style={{ color: colors.muted, marginTop: 2 }}>Une icône sur ton bureau ou ton téléphone, en plein écran, sans passer par le navigateur.</Text>
    </Pressable>
  );
}
