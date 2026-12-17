// Section « Historique » : tous les transferts de la ligue (enchères gagnées, libérations, échanges).
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ErrorText, H2, Loading, P, Segmented } from '../../components/ui';
import { colors, spacing } from '../../lib/theme';
import type { TransferEntry, TransferKind } from '../../lib/types-mercato';
import { useApi } from '../../lib/useApi';
import { formatDay } from './common';

const KIND: Record<TransferKind, { icon: string; label: string }> = {
  auction: { icon: '🔨', label: 'Enchère' },
  release: { icon: '📤', label: 'Libération' },
  trade: { icon: '🤝', label: 'Échange' },
};

export function TransfersSection({ leagueId, refreshKey }: { leagueId: number; refreshKey: number }) {
  const [kind, setKind] = useState<TransferKind | 'ALL'>('ALL');
  const [limit, setLimit] = useState(60);
  const list = useApi<TransferEntry[]>(`/leagues/${leagueId}/transfers?limit=${limit}${kind === 'ALL' ? '' : `&kind=${kind}`}`);
  const reload = list.reload;
  useEffect(() => {
    if (refreshKey > 0) void reload();
  }, [refreshKey, reload]);

  // Regroupement par jour
  const groups: { day: string; items: TransferEntry[] }[] = [];
  for (const t of list.data ?? []) {
    const day = formatDay(t.created_at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(t);
    else groups.push({ day, items: [t] });
  }

  return (
    <View>
      <H2>📜 Historique des transferts</H2>
      <Segmented<TransferKind | 'ALL'>
        value={kind}
        onChange={(k) => {
          setKind(k);
          setLimit(60);
        }}
        options={[
          { value: 'ALL', label: 'Tout' },
          { value: 'auction', label: '🔨 Enchères' },
          { value: 'release', label: '📤 Libérations' },
          { value: 'trade', label: '🤝 Échanges' },
        ]}
      />
      {list.loading && !list.data ? <Loading /> : null}
      <ErrorText>{list.error}</ErrorText>
      {list.data?.length === 0 ? <P muted>Aucun transfert pour l’instant. Le marché est calme… trop calme.</P> : null}
      {groups.map((g) => (
        <View key={g.day} style={{ marginTop: spacing.md }}>
          <Text style={{ color: colors.muted, fontWeight: '700', fontSize: 12, marginBottom: spacing.xs, textTransform: 'uppercase' }}>{g.day}</Text>
          {g.items.map((t) => (
            <TransferRow key={t.id} t={t} leagueId={leagueId} />
          ))}
        </View>
      ))}
      {list.data && list.data.length >= limit && limit < 300 ? (
        <Pressable onPress={() => setLimit((l) => Math.min(300, l + 60))} accessibilityRole="button" style={{ padding: spacing.md, alignItems: 'center' }}>
          <Text style={{ color: colors.accent, fontWeight: '700' }}>Voir plus</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function TransferRow({ t, leagueId }: { t: TransferEntry; leagueId: number }) {
  const k = KIND[t.kind];
  const who = t.player_id ? `${t.first_name} ${t.last_name}` : null;
  let text: string;
  if (t.kind === 'auction') text = `${t.to_team ?? '?'} recrute ${who}`;
  else if (t.kind === 'release') text = `${t.from_team ?? '?'} libère ${who}`;
  else if (who) text = `${who} : ${t.from_team ?? '?'} → ${t.to_team ?? '?'}`;
  else text = `${t.from_team ?? '?'} verse ${t.amount} à ${t.to_team ?? '?'}`;
  const amount = t.kind === 'auction' ? `${t.amount}` : t.kind === 'release' ? `+${t.amount}` : null;
  const time = new Date(t.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return (
    <Pressable
      disabled={!t.player_id}
      onPress={() => router.push(`/player/${leagueId}/${t.player_id}`)}
      accessibilityRole={t.player_id ? 'button' : undefined}
      style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderColor: colors.border }}
    >
      <Text style={{ width: 28, fontSize: 16 }} accessibilityLabel={k.label}>
        {k.icon}
      </Text>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text }} numberOfLines={2}>
          {text}
        </Text>
        <Text style={{ color: colors.faint, fontSize: 11 }}>
          {k.label} • {time}
          {t.club ? ` • ${t.position} ${t.club}` : ''}
        </Text>
      </View>
      {amount ? <Text style={{ color: t.kind === 'release' ? colors.success : colors.gold, fontWeight: '800' }}>{amount}</Text> : null}
    </Pressable>
  );
}
