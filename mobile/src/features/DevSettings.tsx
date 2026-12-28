// Mode développeur (admin du serveur) : vérifier les mises à jour sur GitHub et mettre à jour le jeu.
// Débloqué en touchant 7 fois « Version x.y.z » dans les réglages, puis en entrant la clé admin.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Text } from 'react-native';
import { Button, Card, ErrorText, H2, InfoBox, Input, P, Row } from '../components/ui';
import { compareVersions } from '../components/UpdateBanner';
import { installedAppVersion } from '../lib/appVersion';
import { api, getServerUrl, PERSONAL_KEYS } from '../lib/api';
import { PLAY_STORE } from '../lib/canal';
import { colors, fs } from '../lib/theme';

const DEV_KEY = PERSONAL_KEYS.devKey;

interface MajState {
  serveur: { version: string; commit: string | null };
  github: { sha: string; message: string; date: string; url: string } | null;
  aJour: boolean | null;
  appli: { version: string; apkUrl: string | null; releaseUrl: string } | null;
  demande: string | null;
  dernierResultat: string | null;
}

/** Hook : compte les appuis sur le numéro de version ; au 7e, ouvre le mode développeur. */
export function useDevUnlock(onUnlock: () => void) {
  const taps = useRef<number[]>([]);
  return () => {
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 3000), now];
    if (taps.current.length >= 7) {
      taps.current = [];
      onUnlock();
    }
  };
}

export async function hasDevKey() {
  return !!(await AsyncStorage.getItem(DEV_KEY));
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function DevSettings({ onClose }: { onClose: () => void }) {
  const [key, setKey] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [state, setState] = useState<MajState | null>(null);
  const [busy, setBusy] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async (k: string, refresh = false) => {
    setBusy(true);
    setError(null);
    try {
      const s = await api<MajState>(`/admin/maj${refresh ? '?rafraichir=1' : ''}`, { adminKey: k });
      setState(s);
      return s;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(DEV_KEY).then((k) => {
      if (k) {
        setKey(k);
        load(k);
      }
    });
    return () => {
      if (poll.current) clearInterval(poll.current);
    };
  }, [load]);

  const unlock = async () => {
    const k = input.trim();
    if (!k) return;
    const s = await load(k);
    if (s) {
      await AsyncStorage.setItem(DEV_KEY, k);
      setKey(k);
      setInput('');
    } else {
      setError('Clé admin refusée.');
    }
  };

  const quit = async () => {
    await AsyncStorage.removeItem(DEV_KEY);
    if (poll.current) clearInterval(poll.current);
    onClose();
  };

  const startUpdate = async () => {
    if (!key) return;
    setError(null);
    try {
      await api('/admin/maj', { method: 'POST', adminKey: key });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erreur');
      return;
    }
    setUpdating(true);
    const started = Date.now();
    if (poll.current) clearInterval(poll.current);
    poll.current = setInterval(async () => {
      let s: MajState | null = null;
      try {
        s = await api<MajState>('/admin/maj?rafraichir=1', { adminKey: key });
        setState(s);
      } catch {
        // Le serveur redémarre : on réessaie au tour suivant.
      }
      const finished = s && !s.demande && (s.aJour || s.dernierResultat);
      if (finished || Date.now() - started > 6 * 60_000) {
        if (poll.current) clearInterval(poll.current);
        setUpdating(false);
      }
    }, 10_000);
  };

  if (!key) {
    return (
      <Card>
        <H2>🛠️ Mode développeur</H2>
        <P muted>Entre la clé admin du serveur (dans INFOS-INSTALLATION.txt, ou « bash scripts/bremus.sh cle-admin »).</P>
        <Input label="Clé admin" value={input} onChangeText={setInput} secureTextEntry autoCapitalize="none" />
        {error ? <ErrorText>{error}</ErrorText> : null}
        <Row style={{ gap: 8, marginTop: 8 }}>
          <Button title="Déverrouiller" onPress={unlock} loading={busy} small />
          <Button title="Annuler" variant="ghost" onPress={onClose} small />
        </Row>
      </Card>
    );
  }

  const appVersion = installedAppVersion();
  const newApp = state?.appli && compareVersions(state.appli.version, appVersion) > 0 ? state.appli : null;
  const shortSha = (s?: string | null) => (s ? s.slice(0, 7) : '—');

  return (
    <Card>
      <H2>🛠️ Mode développeur</H2>

      <Text style={{ color: colors.text, fontSize: fs(15), fontWeight: '700', marginTop: 4 }}>Serveur du jeu</Text>
      {state ? (
        <>
          <P muted>
            En service : {/^\d/.test(state.serveur.version) ? `v${state.serveur.version}` : state.serveur.version} ({shortSha(state.serveur.commit)})
          </P>
          {state.github ? (
            <P muted>
              Dernière version sur GitHub : {shortSha(state.github.sha)} — « {state.github.message} » ({fmtDate(state.github.date)})
            </P>
          ) : (
            <P muted>GitHub injoignable pour l’instant.</P>
          )}
          {state.aJour === true ? <InfoBox tone="success">✅ Le serveur est à jour.</InfoBox> : null}
          {state.aJour === false ? <InfoBox tone="warning">⬆️ Une mise à jour est disponible.</InfoBox> : null}
          {state.aJour === null ? (
            <InfoBox>Version du serveur inconnue : la prochaine mise à jour l’indiquera.</InfoBox>
          ) : null}
          {updating ? <InfoBox>⏳ Mise à jour en cours… (1 à 5 minutes, le jeu peut couper quelques secondes)</InfoBox> : null}
          {state.dernierResultat && !updating ? <P muted>Dernier résultat : {state.dernierResultat}</P> : null}
        </>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}

      <Row style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        <Button title="🔄 Vérifier les mises à jour" variant="secondary" small loading={busy} onPress={() => load(key, true)} />
        <Button
          title="⬆️ Mettre à jour le serveur"
          small
          disabled={updating || state?.aJour === true}
          loading={updating}
          onPress={startUpdate}
        />
      </Row>
      <P muted style={{ marginTop: 6 }}>
        Le bouton marche si la mise à jour auto est installée sur le serveur (« bash scripts/maj-auto.sh --installer »).
      </P>

      <Text style={{ color: colors.text, fontSize: fs(15), fontWeight: '700', marginTop: 12 }}>Application</Text>
      <P muted>
        Installée : v{appVersion}
        {state?.appli ? ` — dernière publiée : v${state.appli.version}` : ''}
      </P>
      {newApp && !PLAY_STORE && newApp.apkUrl ? (
        <Button title={`📲 Télécharger l’APK v${newApp.version}`} small onPress={() => Linking.openURL(newApp.apkUrl!)} />
      ) : null}
      {newApp && PLAY_STORE ? <P muted>Mets l’appli à jour depuis le Play Store.</P> : null}

      <Row style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
        <Button title="Ouvrir la page admin" variant="secondary" small onPress={() => Linking.openURL(`${getServerUrl()}/admin`)} />
        <Button title="Quitter le mode développeur" variant="ghost" small onPress={quit} />
      </Row>
    </Card>
  );
}
