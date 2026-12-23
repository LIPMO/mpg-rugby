// Recherche globale : joueurs et clubs du Top 14, mes ligues.
import { router, Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { Badge, Card, ErrorText, H2, Input, Loading, P, Row, Screen } from '../components/ui';
import { ClubCrest } from '../features/top14/common';
import { HelpButton } from '../features/ux';
import { api } from '../lib/api';
import { CLUBS, clubShort } from '../lib/clubs';
import { POSITION_LABELS, STATUS_LABEL } from '../lib/rules';
import { colors, fs, spacing, useDisplaySettings } from '../lib/theme';
import type { SearchResult } from '../lib/types-ux';

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export default function Recherche() {
  useDisplaySettings();
  const [q, setQ] = useState('');
  const [lastResult, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [lastError, setError] = useState<string | null>(null);

  // Recherche « au fil de la frappe », avec un petit délai pour ne pas bombarder le serveur.
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) return;
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = await api<SearchResult>(`/search?q=${encodeURIComponent(query)}`);
        if (!cancelled) {
          setResult(r);
          setError(null);
        }
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
      setLoading(false);
    };
  }, [q]);

  // Moins de 2 lettres : on n'affiche pas d'anciens résultats.
  const active = q.trim().length >= 2;
  const result = active ? lastResult : null;
  const error = active ? lastError : null;
  const needle = fold(q.trim());
  const clubs = active ? Object.keys(CLUBS).filter((c) => fold(c).includes(needle) || clubShort(c).toLowerCase() === needle) : [];
  const empty = result && result.players.length === 0 && result.leagues.length === 0 && clubs.length === 0;

  return (
    <Screen>
      <Stack.Screen options={{ headerRight: () => <HelpButton screen="search" /> }} />
      <Input
        value={q}
        onChangeText={setQ}
        placeholder="🔍 Joueur, club ou ligue…"
        autoFocus
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel="Rechercher un joueur, un club ou une ligue"
      />
      {q.trim().length > 0 && q.trim().length < 2 ? <P muted>Encore une lettre…</P> : null}
      {active && loading && !result ? <Loading /> : null}
      <ErrorText>{error}</ErrorText>
      {empty ? <P muted>Aucun résultat pour « {result.query} ». Essaie le nom de famille ou le club.</P> : null}

      {clubs.length ? (
        <>
          <H2>Clubs</H2>
          {clubs.map((c) => (
            <Card key={c} style={{ padding: spacing.md }} onPress={() => router.push(`/top14/club/${encodeURIComponent(c)}`)} accessibilityLabel={`Club : ${c}`}>
              <Row>
                <ClubCrest club={c} size={36} />
                <Text style={{ flex: 1, color: colors.text, fontWeight: '700', fontSize: fs(16) }}>{c}</Text>
                <Text style={{ color: colors.faint, fontSize: 20 }}>›</Text>
              </Row>
            </Card>
          ))}
        </>
      ) : null}

      {result && result.leagues.length > 0 ? (
        <>
          <H2>Mes ligues</H2>
          {result.leagues.map((l) => (
            <Pressable key={l.id} accessibilityRole="button" onPress={() => router.push(`/league/${l.id}`)}>
              <Card style={{ padding: spacing.md }}>
                <Row style={{ justifyContent: 'space-between' }}>
                  <Text style={{ color: colors.text, fontWeight: '700', fontSize: fs(16), flex: 1 }}>{l.name}</Text>
                  <Badge label={STATUS_LABEL[l.status].label} color={STATUS_LABEL[l.status].color} />
                </Row>
                <Text style={{ color: colors.muted, fontSize: fs(13) }}>{l.team_name}</Text>
              </Card>
            </Pressable>
          ))}
        </>
      ) : null}

      {result && result.players.length > 0 ? (
        <>
          <H2>Joueurs du Top 14</H2>
          <Card style={{ paddingVertical: spacing.xs }}>
            {result.players.map((p, i) => (
              <Pressable
                key={p.id}
                accessibilityRole="button"
                accessibilityLabel={`${p.first_name} ${p.last_name}, ${POSITION_LABELS[p.position]}, ${p.club}`}
                onPress={() => router.push(result.leagueId ? `/player/${result.leagueId}/${p.id}` : `/top14/joueur/${p.id}`)}
                style={{ paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: colors.border }}
              >
                <Row>
                  <PlayerAvatar size={40} photo={p.photo} name={`${p.first_name} ${p.last_name}`} club={p.club} borderColor="#fff7ea" />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.text, fontSize: fs(15) }}>
                      {p.first_name} {p.last_name}
                    </Text>
                    <Text style={{ color: colors.muted, fontSize: fs(12) }}>
                      {POSITION_LABELS[p.position]} • {p.club}
                      {p.owner_team ? ` • chez ${p.owner_team}` : result.leagueId ? ' • libre' : ''}
                    </Text>
                  </View>
                  <Text style={{ color: colors.gold, fontWeight: '700', fontSize: fs(14) }}>{p.price}</Text>
                </Row>
              </Pressable>
            ))}
          </Card>
          {result.players.length >= 30 ? <P muted>Seuls les 30 premiers résultats sont affichés : précise ta recherche.</P> : null}
        </>
      ) : null}
      <View style={{ height: spacing.xl }} />
    </Screen>
  );
}
