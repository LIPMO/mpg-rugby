// Changement de mot de passe (Réglages, et obligatoire après un mot de passe provisoire donné par l'admin).
import { useState } from 'react';
import { Button, ErrorText, InfoBox, Input } from '../components/ui';
import { api } from '../lib/api';
import { notify } from '../lib/dialog';
import { useSession } from '../lib/session';
import type { AuthResponse } from '../lib/types';

export function ChangePasswordForm({ provisional }: { provisional?: boolean }) {
  const { signIn } = useSession();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    if (next.length < 8) return setError('Le nouveau mot de passe doit faire 8 caractères minimum.');
    if (next !== confirmation) return setError('Les deux nouveaux mots de passe ne sont pas identiques.');
    setBusy(true);
    try {
      const auth = await api<AuthResponse>('/me/password', { method: 'POST', body: { currentPassword: current, newPassword: next } });
      await signIn(auth);
      setCurrent('');
      setNext('');
      setConfirmation('');
      notify('Mot de passe changé', 'Tes autres appareils ont été déconnectés : reconnecte-les avec ce nouveau mot de passe.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {provisional ? (
        <InfoBox tone="warning">Tu utilises un mot de passe provisoire donné par l’admin. Choisis ton propre mot de passe maintenant.</InfoBox>
      ) : null}
      <Input
        label={provisional ? 'Mot de passe provisoire' : 'Mot de passe actuel'}
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        autoComplete="current-password"
      />
      <Input label="Nouveau mot de passe" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" placeholder="8 caractères minimum" />
      <Input label="Confirme le nouveau mot de passe" value={confirmation} onChangeText={setConfirmation} secureTextEntry autoComplete="new-password" onSubmitEditing={submit} />
      <ErrorText>{error}</ErrorText>
      <Button title="Changer mon mot de passe" onPress={submit} loading={busy} disabled={!current || !next} />
    </>
  );
}
