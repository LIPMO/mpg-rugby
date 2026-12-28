// Entrer dans une ligue sans attendre : partie express contre des bots, ligues ouvertes à tous.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { LeagueEmblem } from '../../components/LeagueEmblem';
import { Button, Card, ErrorText, FadeIn, Input, P, Row, Segmented } from '../../components/ui';
import { api, PERSONAL_KEYS } from '../../lib/api';
import { STATUS_LABEL } from '../../lib/rules';
import { useSession } from '../../lib/session';
import { colors, fonts, fs, spacing } from '../../lib/theme';
import type { League } from '../../lib/types';
import { useApi } from '../../lib/useApi';
import { plural } from './common';

const LAST_TEAM = PERSONAL_KEYS.teamName;

/** Nom d'équipe : le dernier utilisé, sinon « Les Copains de … ». */
export function useTeamName() {
  const { user } = useSession();
  const [name, setName] = useState('');
  useEffect(() => {
    void AsyncStorage.getItem(LAST_TEAM)
      .catch(() => null)
      .then((v) => setName((cur) => cur || v || (user ? `XV de ${user.username}`.slice(0, 30) : '')));
  }, [user]);
  const remember = () => void AsyncStorage.setItem(LAST_TEAM, name.trim()).catch(() => undefined);
  return { name, setName, remember };
}

interface Quick {
  id: number;
  name: string;
  startGameweek: number;
  rounds: number;
  star: { player: string; price: number } | null;
}

/** ⚡ Partie express : une ligue complète, effectifs tirés au sort, saison lancée. */
export function QuickLeague({ onCancel, onCreated }: { onCancel?: () => void; onCreated?: () => void }) {
  const team = useTeamName();
  const [opponents, setOpponents] = useState('3');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Quick | null>(null);

  async function create() {
    setBusy(true);
    setError(null);
    try {
      const league = await api<Quick>('/leagues/quick', { method: 'POST', body: { teamName: team.name.trim(), opponents: Number(opponents) } });
      team.remember();
      setMade(league);
      onCreated?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (made) {
    const open = (tab: string) => {
      router.push(`/league/${made.id}?tab=${tab}`);
      onCancel?.();
    };
    return (
      <FadeIn>
        <Card strong style={{ alignItems: 'center' }}>
          <Text style={{ fontSize: 44 }}>🎉</Text>
          <Text style={{ color: colors.text, fontSize: fs(20), fontWeight: '900', textAlign: 'center', fontFamily: fonts.family }}>{made.name} est lancée !</Text>
          <P muted style={{ textAlign: 'center', marginTop: spacing.xs }}>
            {made.star ? `Ta tête d’affiche : ${made.star.player}, ${made.star.price} M€. ` : ''}
            {plural(made.rounds, 'journée')} au programme, à partir de la J{made.startGameweek} du Top 14.
          </P>
          <Button title="📋 Voir mon XV" onPress={() => open('lineup')} style={{ alignSelf: 'stretch' }} />
          <Button title="Inviter mes potes à prendre la place d’un bot" variant="ghost" small onPress={() => open('team')} />
        </Card>
      </FadeIn>
    );
  }
  return (
    <Card strong>
      <Text style={{ color: colors.text, fontSize: fs(19), fontWeight: '900', letterSpacing: -0.3, fontFamily: fonts.family }}>⚡ Partie express</Text>
      <P muted style={{ marginTop: 4 }}>Un vrai effectif du Top 14 tiré au sort, des adversaires prêts à jouer, et ton premier duel dès la prochaine journée.</P>
      <Input label="Nom de ton équipe" value={team.name} onChangeText={team.setName} placeholder="Les Saucissons Volants" maxLength={30} />
      <Text style={{ color: colors.muted, fontSize: fs(13), marginBottom: 6 }}>Adversaires</Text>
      <Segmented
        value={opponents}
        onChange={setOpponents}
        options={['1', '3', '5', '7'].map((v) => ({ value: v, label: v }))}
      />
      <P muted style={{ fontSize: fs(12.5), marginTop: spacing.sm }}>Ce sont des bots : tes potes pourront prendre leur place avec le code de la ligue.</P>
      <ErrorText>{error}</ErrorText>
      <Button title="C’est parti !" onPress={create} loading={busy} disabled={team.name.trim().length < 2} />
      {onCancel ? <Button title="Annuler" variant="ghost" onPress={onCancel} /> : null}
    </Card>
  );
}

interface OpenLeague {
  id: number;
  name: string;
  status: 'mercato' | 'season';
  managers: number;
  bots: number;
  max_members: number;
  owner: string | null;
  places: number;
}

/** Ligues ouvertes à tous : on choisit un nom d'équipe et on entre. */
export function OpenLeagues({ limit = 30 }: { limit?: number }) {
  const { data, error, reload } = useApi<{ leagues: OpenLeague[] }>('/leagues/ouvertes');
  const team = useTeamName();
  const [chosen, setChosen] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function join(id: number) {
    setBusy(true);
    setProblem(null);
    try {
      const league = await api<League>(`/leagues/${id}/rejoindre`, { method: 'POST', body: { teamName: team.name.trim() } });
      team.remember();
      setChosen(null);
      void reload();
      router.push(`/league/${league.id}`);
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorText>{error}</ErrorText>;
  if (!data) return null;
  if (!data.leagues.length) {
    return <P muted style={{ fontSize: fs(13) }}>Aucune ligue ouverte pour l’instant. Crée la tienne et ouvre-la à tous dans son onglet 👥 Ligue.</P>;
  }
  return (
    <>
      {data.leagues.slice(0, limit).map((l) => (
        <Card key={l.id} style={{ padding: spacing.md }}>
          <Row>
            <LeagueEmblem name={l.name} size={42} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontWeight: '800', fontSize: fs(16) }}>
                {l.name}
              </Text>
              <Text numberOfLines={1} style={{ color: colors.muted, fontSize: fs(12.5) }}>
                {plural(l.managers, 'manager')} · {plural(l.places, 'place')} · {STATUS_LABEL[l.status].label.toLowerCase()}
              </Text>
            </View>
            {chosen === l.id ? null : <Button title="Rejoindre" small variant="secondary" onPress={() => setChosen(l.id)} />}
          </Row>
          {chosen === l.id ? (
            <FadeIn style={{ marginTop: spacing.md }}>
              {l.status === 'season' ? <P muted style={{ fontSize: fs(12.5) }}>La saison est lancée : tu reprends l’équipe d’un bot, avec ses joueurs et ses points.</P> : null}
              <Input label="Nom de ton équipe" value={team.name} onChangeText={team.setName} placeholder="Les Saucissons Volants" maxLength={30} />
              <ErrorText>{problem}</ErrorText>
              <Row>
                <Button title="Entrer dans la ligue" small onPress={() => void join(l.id)} loading={busy} disabled={team.name.trim().length < 2} style={{ flex: 1 }} />
                <Button title="Annuler" small variant="ghost" onPress={() => setChosen(null)} />
              </Row>
            </FadeIn>
          ) : null}
        </Card>
      ))}
    </>
  );
}
