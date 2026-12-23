// Panneau du président : bots, draft express, lancement de la saison, ouverture et horloge du mercato.
import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, Checkbox, ErrorText, H2, P, Row, Segmented } from '../../components/ui';
import { api } from '../../lib/api';
import { confirm, notify } from '../../lib/dialog';
import { colors, fs, spacing } from '../../lib/theme';
import type { LeagueDetail } from '../../lib/types';
import { plural } from '../play/common';

const FULL_SQUAD = 23;

/** Exécute une action du président, avec l'état d'attente et l'erreur au même endroit. */
function useAction(reload: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run<T>(key: string, path: string, options: { method: string; body?: unknown }, done?: (r: T) => void) {
    setBusy(key);
    setError(null);
    try {
      const r = await api<T>(path, options);
      done?.(r);
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return { busy, error, run };
}

/** Avant la saison : compléter la ligue et donner le coup d'envoi. */
export function LaunchPanel({ detail, reload }: { detail: LeagueDetail; reload: () => void }) {
  const { league, members } = detail;
  const { busy, error, run } = useAction(reload);
  const [short, setShort] = useState(false);
  const base = `/leagues/${league.id}`;
  const free = league.max_members - members.length;
  const incomplete = members.filter((m) => m.roster_size < FULL_SQUAD).length;
  const odd = members.length % 2 !== 0;

  async function draft() {
    const ok = await confirm('Lancer la draft express ?', 'Chaque équipe reçoit tout de suite les joueurs qui lui manquent, tirés au sort selon son budget. Les joueurs déjà achetés sont gardés.', 'C’est parti');
    if (!ok) return;
    await run<{ players: number; members: number; stars: { team: string; player: string }[] }>('draft', `${base}/draft`, { method: 'POST' }, (r) =>
      notify('Draft terminée ⚡', `${plural(r.players, 'joueur réparti', 'joueurs répartis')} entre ${plural(r.members, 'équipe')}. Le détail est au Comptoir.`),
    );
  }

  async function start() {
    const extra = [odd ? 'Un bot complète la ligue pour que chacun ait un adversaire.' : '', incomplete ? 'Les effectifs incomplets sont complétés par tirage au sort.' : ''].filter(Boolean).join(' ');
    const ok = await confirm('Donner le coup d’envoi ?', `Le calendrier des duels est créé et la saison commence à la prochaine journée du Top 14. ${extra}`.trim(), 'Lancer la saison');
    if (!ok) return;
    await run<{ startGameweek: number; rounds: number }>('start', `${base}/start`, { method: 'POST', body: { complete: incomplete > 0, bots: odd, short } }, (r) =>
      notify('C’est parti ! 🏉', `${plural(r.rounds, 'journée')} au programme, à partir de la J${r.startGameweek} du Top 14.`),
    );
  }

  return (
    <Card strong>
      <H2>🚀 Prêts pour le coup d’envoi ?</H2>
      <Check ok={!odd} text={odd ? `${plural(members.length, 'équipe')} : il en manque une, un bot la prendra` : `${members.length} équipes, tout le monde a un adversaire`} />
      <Check ok={!incomplete} text={incomplete ? `${plural(incomplete, 'effectif à compléter', 'effectifs à compléter')} (${FULL_SQUAD} joueurs chacun)` : 'Tous les effectifs sont au complet'} />
      <Row style={{ flexWrap: 'wrap', marginTop: spacing.sm }}>
        <Button title="🤖 Ajouter un bot" small variant="secondary" disabled={free < 1} loading={busy === 'bot'} onPress={() => void run('bot', `${base}/bots`, { method: 'POST', body: { count: 1 } })} style={{ flexGrow: 1 }} />
        {free > 1 ? <Button title={`Remplir (${free})`} small variant="secondary" loading={busy === 'bots'} onPress={() => void run('bots', `${base}/bots`, { method: 'POST', body: { count: free } })} style={{ flexGrow: 1 }} /> : null}
        {incomplete ? <Button title="⚡ Draft express" small variant="secondary" loading={busy === 'draft'} onPress={draft} style={{ flexGrow: 1 }} /> : null}
      </Row>
      <P muted style={{ fontSize: fs(12.5), marginTop: spacing.sm }}>Un pote qui arrive plus tard prend la place d’un bot, avec son équipe et ses points.</P>
      <Checkbox checked={short} onChange={setShort}>
        <Text style={{ color: colors.text, fontSize: fs(14) }}>Saison courte</Text>
        <Text style={{ color: colors.muted, fontSize: fs(12.5) }}>Chacun affronte les autres une ou deux fois, au lieu de jouer jusqu’à la fin du Top 14.</Text>
      </Checkbox>
      <ErrorText>{error}</ErrorText>
      <Button title="Lancer la saison" variant="success" onPress={start} loading={busy === 'start'} />
    </Card>
  );
}

function Check({ ok, text }: { ok: boolean; text: string }) {
  return (
    <Row style={{ alignItems: 'flex-start', marginBottom: 4 }}>
      <Text style={{ fontSize: fs(14) }}>{ok ? '✅' : '🟠'}</Text>
      <Text style={{ flex: 1, color: ok ? colors.text : colors.warning, fontSize: fs(14), lineHeight: 20 }}>{text}</Text>
    </Row>
  );
}

const CLOCKS = [
  { value: '0', label: 'À la main' },
  { value: '1', label: '1 h' },
  { value: '6', label: '6 h' },
  { value: '12', label: '12 h' },
  { value: '24', label: '24 h' },
  { value: '48', label: '48 h' },
];

/** Réglages de la ligue, à tout moment. */
export function LeagueSettings({ detail, reload }: { detail: LeagueDetail; reload: () => void }) {
  const { league } = detail;
  const { busy, error, run } = useAction(reload);
  const clock = String(league.mercato_hours ?? 0);
  return (
    <Card style={busy ? { opacity: 0.7 } : undefined}>
      <H2>⚙️ Réglages de la ligue</H2>
      <Checkbox checked={!!league.is_open} onChange={(open) => void run('open', `/leagues/${league.id}/ouverte`, { method: 'PUT', body: { open } })}>
        <Text style={{ color: colors.text, fontSize: fs(14), fontWeight: '700' }}>Ligue ouverte à tous</Text>
        <Text style={{ color: colors.muted, fontSize: fs(12.5) }}>Elle apparaît dans l’onglet 🎮 Jouer : n’importe quel joueur du serveur peut prendre une place libre ou celle d’un bot.</Text>
      </Checkbox>
      <View>
        <Text style={{ color: colors.text, fontSize: fs(14), fontWeight: '700' }}>Durée d’un tour de mercato</Text>
        <Text style={{ color: colors.muted, fontSize: fs(12.5), marginBottom: spacing.sm }}>Avec une horloge, les tours se closent tout seuls. À la main, c’est toi qui décides.</Text>
        <Segmented value={clock} onChange={(v) => v !== clock && void run('clock', `/leagues/${league.id}/clock`, { method: 'PUT', body: { hours: Number(v) } })} options={CLOCKS} />
      </View>
      <ErrorText>{error}</ErrorText>
    </Card>
  );
}
