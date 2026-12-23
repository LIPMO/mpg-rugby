// Réglages : compte, serveur, tutoriel, pages légales, déconnexion, suppression du compte.
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';
import { Button, Card, Checkbox, ErrorText, H2, InfoBox, Input, P, RoleBadge, Row, Screen, Segmented, UserAvatar } from '../components/ui';
import { isStaff } from '../lib/community';
import { HelpButton } from '../features/ux';
import { ChangePasswordForm } from '../features/ChangePassword';
import { NotificationSettings } from '../features/NotificationSettings';
import { DevSettings, hasDevKey, useDevUnlock } from '../features/DevSettings';
import { api } from '../lib/api';
import { installedAppVersion } from '../lib/appVersion';
import { confirm, notify } from '../lib/dialog';
import { useSession } from '../lib/session';
import { ACCENT_CHOICES, colors, fs, radius, setDisplaySettings, spacing, type TextSize, useDisplaySettings } from '../lib/theme';
import { clearApiCache } from '../lib/useApi';

export default function Settings() {
  const { user, serverUrl, signOut } = useSession();
  useDisplaySettings(); // redessine l'écran quand l'affichage change
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [showDelete, setShowDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devMode, setDevMode] = useState(false);
  const onVersionTap = useDevUnlock(() => setDevMode(true));
  useEffect(() => {
    hasDevKey().then((v) => v && setDevMode(true));
  }, []);

  async function deleteAccount() {
    const ok = await confirm(
      'Supprimer définitivement ton compte ?',
      'Ton profil, ton nom d’utilisateur et tes accès sont effacés. Tes équipes restent dans les ligues sous le nom « Équipe supprimée » pour ne pas fausser le classement des autres. Action irréversible.',
      'Supprimer',
      true,
    );
    if (!ok) return;
    setDeleting(true);
    setError(null);
    try {
      await api('/me/delete', { method: 'POST', body: { password } });
      notify('Compte supprimé', 'Toutes tes données personnelles ont été effacées. Merci d’avoir joué !');
      await signOut();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Screen>
      <Stack.Screen options={{ headerRight: () => <HelpButton screen="settings" /> }} />
      <Card strong>
        <Row>
          <UserAvatar name={user?.username ?? '?'} size={56} />
          <View style={{ flex: 1 }}>
            <Row style={{ gap: 6 }}>
              <Text style={{ color: colors.text, fontSize: fs(20), fontWeight: '800', letterSpacing: -0.3 }}>{user?.username}</Text>
              <RoleBadge role={user?.role} />
            </Row>
            <Text style={{ color: colors.muted, fontSize: fs(13), marginTop: 2 }}>
              Au comptoir depuis {user?.created_at ? new Date(user.created_at.includes('T') ? user.created_at : `${user.created_at.replace(' ', 'T')}Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : '—'}
            </Text>
          </View>
        </Row>
        <Row style={{ marginTop: spacing.md }}>
          {user ? <Button title="👤 Mon profil" variant="secondary" small onPress={() => router.push(`/profil/${user.id}`)} style={{ flex: 1 }} /> : null}
          <Button title="Se déconnecter" variant="ghost" small onPress={signOut} style={{ flex: 1 }} />
        </Row>
        {isStaff(user, 'chat.moderate') ? <Button title="🛡️ Modération du Bar" variant="secondary" onPress={() => router.push('/moderation')} style={{ marginTop: spacing.sm }} /> : null}
      </Card>

      <Card>
        <H2>🔑 Mot de passe</H2>
        <ChangePasswordForm provisional={user?.mustChangePassword} />
        <P muted style={{ fontSize: 12 }}>Mot de passe oublié ? Pas d’e-mail ici : demande un mot de passe provisoire à l’admin du serveur.</P>
      </Card>

      <DisplaySettingsCard />

      <NotificationSettings />

      <Card>
        <H2>Aide</H2>
        <Button title="📖 Tutoriel & règles du jeu" variant="secondary" onPress={() => router.push('/rules')} />
      </Card>

      <Card>
        <H2>Serveur</H2>
        <P>Tu joues sur le serveur officiel : <Text style={{ color: colors.accent, fontWeight: '700' }}>{serverUrl.replace(/^https?:\/\//, '')}</Text></P>
      </Card>

      <Card>
        <H2>Informations légales</H2>
        <Button title="Conditions d’utilisation" variant="ghost" onPress={() => Linking.openURL(`${serverUrl}/cgu`)} />
        <Button title="Politique de confidentialité" variant="ghost" onPress={() => Linking.openURL(`${serverUrl}/confidentialite`)} />
        <P muted style={{ fontSize: 12 }}>
          Mon Brémus est un jeu indépendant, sans aucun lien avec la Ligue Nationale de Rugby (LNR), la Fédération Française de Rugby (FFR) ou les clubs du
          Top 14.
        </P>
        <Pressable onPress={onVersionTap} accessibilityLabel="Version de l’appli">
          <P muted style={{ fontSize: 12 }}>Version {installedAppVersion()}</P>
        </Pressable>
      </Card>

      {devMode ? <DevSettings onClose={() => setDevMode(false)} /> : null}

      <Card>
        <H2>Zone dangereuse</H2>
        {!showDelete ? (
          <Button title="Supprimer mon compte" variant="danger" onPress={() => setShowDelete(true)} />
        ) : (
          <>
            <InfoBox tone="warning">Pour confirmer, saisis ton mot de passe.</InfoBox>
            <Input value={password} onChangeText={setPassword} secureTextEntry placeholder="Mot de passe" />
            <ErrorText>{error}</ErrorText>
            <Button title="Supprimer définitivement" variant="danger" onPress={deleteAccount} loading={deleting} disabled={!password} />
            <Button title="Annuler" variant="ghost" onPress={() => setShowDelete(false)} />
          </>
        )}
      </Card>
    </Screen>
  );
}

/** Réglages d'affichage : taille du texte, couleur d'accent, animations (gardés sur cet appareil). */
function DisplaySettingsCard() {
  const display = useDisplaySettings();
  return (
    <Card>
      <H2>🎨 Affichage</H2>
      <P muted style={{ marginBottom: spacing.xs }}>Taille du texte</P>
      <Segmented<TextSize>
        value={display.textSize}
        onChange={(textSize) => void setDisplaySettings({ textSize })}
        options={[
          { value: 'normal', label: 'Aa Normal' },
          { value: 'large', label: 'Aa Grand' },
        ]}
      />
      <P muted style={{ marginTop: spacing.md, marginBottom: spacing.xs }}>Couleur d’accent</P>
      <Row style={{ flexWrap: 'wrap', marginBottom: spacing.md }}>
        {ACCENT_CHOICES.map((c) => {
          const selected = display.accent === c.value;
          return (
            <Pressable
              key={c.value}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`Couleur ${c.label}`}
              onPress={() => void setDisplaySettings({ accent: c.value })}
              style={{ alignItems: 'center', width: 72 }}
            >
              <View
                style={{
                  width: 40, height: 40, borderRadius: 20, backgroundColor: c.value, borderWidth: 3,
                  borderColor: selected ? colors.text : 'transparent', alignItems: 'center', justifyContent: 'center',
                }}
              >
                {selected ? <Text style={{ color: '#2a1607', fontWeight: '900' }}>✓</Text> : null}
              </View>
              <Text style={{ color: selected ? colors.text : colors.muted, fontSize: fs(12), marginTop: 4 }}>{c.label}</Text>
            </Pressable>
          );
        })}
      </Row>
      <Checkbox checked={display.reduceMotion} onChange={(reduceMotion) => void setDisplaySettings({ reduceMotion })}>
        <Text style={{ color: colors.text, fontSize: fs(15) }}>Réduire les animations</Text>
        <Text style={{ color: colors.muted, fontSize: fs(12) }}>Pas de transitions entre les écrans ni de fondus.</Text>
      </Checkbox>
      <View style={{ backgroundColor: colors.field, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border }}>
        <Text style={{ color: colors.accent, fontWeight: '800', fontSize: fs(15) }}>Aperçu 🏉</Text>
        <Text style={{ color: colors.text, fontSize: fs(15) }}>Essai transformé sous les poteaux !</Text>
      </View>
      <Button
        title="🧹 Vider les données hors-ligne"
        variant="ghost"
        onPress={() => void clearApiCache().then(() => notify('C’est fait', 'Les données gardées pour le mode hors-ligne ont été effacées.'))}
        style={{ marginTop: spacing.sm }}
      />
    </Card>
  );
}
