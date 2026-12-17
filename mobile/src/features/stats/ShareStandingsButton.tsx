// Bouton « Partager le classement » : texte joliment formaté (médailles) généré par le serveur.
import { useState } from 'react';
import { Button, ErrorText } from '../../components/ui';
import { api } from '../../lib/api';
import { notify } from '../../lib/dialog';
import { shareText } from './share';

export function ShareStandingsButton({ leagueId, leagueName }: { leagueId: number; leagueName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function share() {
    setBusy(true);
    setError(null);
    try {
      const { text } = await api<{ text: string }>(`/leagues/${leagueId}/standings/share`);
      const outcome = await shareText(text, `Classement — ${leagueName}`);
      if (outcome === 'copied') notify('Classement copié 📋', 'Colle-le dans ton groupe de potes pour chambrer comme il se doit !');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button title="📣 Partager le classement" variant="secondary" small onPress={share} loading={busy} />
      <ErrorText>{error}</ErrorText>
    </>
  );
}
