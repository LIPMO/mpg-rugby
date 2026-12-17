// Bouton du président : archive la saison terminée au palmarès et relance un mercato.
import { useState } from 'react';
import { Button, ErrorText } from '../../components/ui';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';

export function NewSeasonButton({ leagueId, onDone }: { leagueId: number; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    const ok = await confirm(
      'Lancer une nouvelle saison ?',
      'Le classement final part au palmarès. Effectifs, budgets, compos et matchs sont remis à zéro et la ligue repasse au mercato. Les comptes et le Comptoir ne bougent pas. Impossible de revenir en arrière !',
      'Nouvelle saison',
      true,
    );
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ archivedSeason: number; season: number; champion: string | null }>(`/leagues/${leagueId}/new-season`, { method: 'POST' });
      notify(`Saison ${r.season} lancée 🔁`, `La saison ${r.archivedSeason} est au palmarès${r.champion ? ` (champion : ${r.champion})` : ''}. Direction le mercato !`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button title="🔁 Nouvelle saison" variant="success" onPress={start} loading={busy} />
      <ErrorText>{error}</ErrorText>
    </>
  );
}
