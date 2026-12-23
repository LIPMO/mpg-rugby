// Carte « Notifications » des réglages (Android) : autorisation, choix des alertes, essai.
import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { Button, Card, Checkbox, H2, InfoBox, P } from '../components/ui';
import {
  DEFAULT_PREFS,
  getNotifPrefs,
  getPermission,
  type NotifPrefs,
  NOTIFS_SUPPORTED,
  sendTestNotification,
  setNotifPrefs,
  setupNotifications,
} from '../lib/notifications';

export function NotificationSettings() {
  const [prefs, setPrefs] = useState<NotifPrefs>(DEFAULT_PREFS);
  const [permission, setPermission] = useState<string>('undetermined');

  useEffect(() => {
    void getNotifPrefs().then(setPrefs);
    void getPermission().then(setPermission);
  }, []);

  if (!NOTIFS_SUPPORTED) {
    return (
      <Card>
        <H2>🔔 Notifications</H2>
        <P muted>
          Les rappels de compo et les alertes du Comptoir arrivent sur l’application Android. Sur le web, pense à passer voir ta ligue avant le coup
          d’envoi !
        </P>
      </Card>
    );
  }

  function toggle(key: keyof NotifPrefs) {
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    void setNotifPrefs(next);
  }

  async function enable() {
    const ok = await setupNotifications();
    setPermission(ok ? 'granted' : 'denied');
    if (!ok) void Linking.openSettings();
  }

  return (
    <Card>
      <H2>🔔 Notifications</H2>
      {permission !== 'granted' ? (
        <>
          <InfoBox tone="warning">
            Les notifications sont coupées. Active-les pour ne jamais oublier ta compo{permission === 'denied' ? ' (dans les réglages Android → Notifications)' : ''}.
          </InfoBox>
          <Button title="Activer les notifications" onPress={enable} />
        </>
      ) : (
        <>
          <Checkbox checked={prefs.lineup} onChange={() => toggle('lineup')}>
            ⏰ Rappel 24 h et 2 h avant le coup d’envoi si ma compo n’est pas validée
          </Checkbox>
          <Checkbox checked={prefs.news} onChange={() => toggle('news')}>
            📣 Résultats, mercato, pronos et annonces du speaker
          </Checkbox>
          <Checkbox checked={prefs.chat} onChange={() => toggle('chat')}>
            💬 Messages privés, demandes d’amis et Comptoir
          </Checkbox>
          <P muted style={{ fontSize: 12 }}>
            Les nouveautés sont relevées toutes les 15 minutes environ (Android décide du moment exact). Si rien n’arrive, retire Mon Brémus de
            l’« optimisation de la batterie ».
          </P>
          <Button title="Envoyer une notification d’essai" variant="secondary" onPress={() => void sendTestNotification()} />
        </>
      )}
    </Card>
  );
}
