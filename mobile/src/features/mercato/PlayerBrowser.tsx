// Liste des joueurs du mercato : filtres et tris avancés, forme, liste de souhaits ⭐ et comparateur.
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { PlayerAvatar } from '../../components/PlayerAvatar';
import { Button, Checkbox, ErrorText, H2, InfoBox, Input, Loading, P, Row, Segmented } from '../../components/ui';
import { api } from '../../lib/api';
import { notify } from '../../lib/dialog';
import { POSITION_LABELS, POSITIONS } from '../../lib/rules';
import { colors, radius, spacing } from '../../lib/theme';
import type { Position } from '../../lib/types';
import type { PlayerSearchResult, PlayerSort, ScoutedPlayer } from '../../lib/types-mercato';
import { useApi } from '../../lib/useApi';
import { Chip, IconButton, LastRatings, RatingChip, StarButton } from './common';

const SORTS: { value: PlayerSort; label: string }[] = [
  { value: 'price', label: '💰 Prix' },
  { value: 'rating', label: '⭐ Note moy.' },
  { value: 'form', label: '📈 Forme' },
  { value: 'name', label: '🔤 Nom' },
];

export function PlayerBrowser({
  leagueId,
  myMemberId,
  refreshKey,
  onBid,
  onProposeTrade,
}: {
  leagueId: number;
  myMemberId: number;
  /** Change de valeur pour forcer un rechargement (après une enchère, un tour clôturé…). */
  refreshKey: number;
  onBid: (p: ScoutedPlayer) => void;
  onProposeTrade: (p: ScoutedPlayer) => void;
}) {
  const [position, setPosition] = useState<Position | 'ALL'>('ALL');
  const [club, setClub] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [availableOnly, setAvailableOnly] = useState(true);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sort, setSort] = useState<PlayerSort>('price');
  const [asc, setAsc] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState<{ query: string; limit: number }>({ query: '', limit: 40 });
  const [compare, setCompare] = useState<number[] | null>(null);

  const clubs = useApi<string[]>('/clubs');

  const query = useMemo(() => {
    const q = new URLSearchParams();
    if (position !== 'ALL') q.set('position', position);
    if (club !== 'ALL') q.set('club', club);
    if (search.trim().length >= 2) q.set('search', search.trim());
    if (minPrice) q.set('minPrice', minPrice);
    if (maxPrice) q.set('maxPrice', maxPrice);
    if (availableOnly) q.set('available', 'true');
    if (favoritesOnly) q.set('favorites', 'true');
    q.set('sort', sort);
    q.set('order', asc ? 'asc' : 'desc');
    return q.toString();
  }, [position, club, search, minPrice, maxPrice, availableOnly, favoritesOnly, sort, asc]);

  // Nombre de joueurs affichés : revient à 40 dès que les filtres changent.
  const limit = page.query === query ? page.limit : 40;
  const setLimit = (fn: (l: number) => number) => setPage({ query, limit: fn(limit) });
  const players = useApi<PlayerSearchResult>(`/leagues/${leagueId}/mercato/players?${query}&limit=${limit}`);
  const reload = players.reload;
  useEffect(() => {
    if (refreshKey > 0) void reload();
  }, [refreshKey, reload]);

  // Tri par nom : A→Z par défaut ; sinon du plus grand au plus petit.
  function changeSort(s: PlayerSort) {
    setSort(s);
    setAsc(s === 'name');
  }

  async function toggleFavorite(p: ScoutedPlayer) {
    const next = !p.is_favorite;
    const patch = (fav: boolean) =>
      players.setData((d) => (d ? { ...d, players: d.players.map((x) => (x.id === p.id ? { ...x, is_favorite: fav } : x)) } : d));
    patch(next);
    try {
      await api(`/leagues/${leagueId}/wishlist/${p.id}`, { method: next ? 'PUT' : 'DELETE' });
      if (favoritesOnly && !next) void players.reload();
    } catch (e) {
      patch(!next);
      notify('Oups', (e as Error).message);
    }
  }

  function toggleCompare(id: number) {
    setCompare((c) => {
      const cur = c ?? [];
      if (cur.includes(id)) return cur.filter((x) => x !== id);
      return cur.length >= 2 ? [cur[1], id] : [...cur, id];
    });
  }

  const activeFilters = [club !== 'ALL', !!minPrice, !!maxPrice, favoritesOnly].filter(Boolean).length;
  const data = players.data;

  return (
    <View>
      <Row style={{ justifyContent: 'space-between', marginTop: spacing.sm }}>
        <H2 style={{ marginBottom: 0 }}>Joueurs</H2>
        <Row>
          <IconButton
            icon="⚖️"
            label={compare ? 'Quitter le mode comparaison' : 'Comparer deux joueurs'}
            active={compare !== null}
            onPress={() => setCompare((c) => (c ? null : []))}
          />
          <IconButton
            icon="⭐"
            label={favoritesOnly ? 'Afficher tous les joueurs' : 'Afficher seulement ma liste de souhaits'}
            active={favoritesOnly}
            onPress={() => setFavoritesOnly((f) => !f)}
          />
          <IconButton
            icon="⚙️"
            label={showFilters ? 'Masquer les filtres avancés' : 'Afficher les filtres avancés'}
            active={showFilters || activeFilters > 0}
            onPress={() => setShowFilters((s) => !s)}
          />
        </Row>
      </Row>

      <Segmented<Position | 'ALL'>
        value={position}
        onChange={setPosition}
        options={[{ value: 'ALL', label: 'Tous' }, ...POSITIONS.map((p) => ({ value: p, label: POSITION_LABELS[p] }))]}
      />
      <View style={{ height: spacing.sm }} />
      <Input placeholder="Rechercher un joueur ou un club…" value={search} onChangeText={setSearch} accessibilityLabel="Rechercher un joueur" />

      {showFilters ? (
        <View style={{ backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginBottom: spacing.md }}>
          <Text style={{ color: colors.muted, fontSize: 12, marginBottom: spacing.xs }}>Club</Text>
          <Segmented<string>
            value={club}
            onChange={setClub}
            options={[{ value: 'ALL', label: 'Tous' }, ...(clubs.data ?? []).map((c) => ({ value: c, label: c }))]}
          />
          <Row style={{ marginTop: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <Input label="Prix min." value={minPrice} onChangeText={(t) => setMinPrice(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="0" />
            </View>
            <View style={{ flex: 1 }}>
              <Input label="Prix max." value={maxPrice} onChangeText={(t) => setMaxPrice(t.replace(/[^0-9]/g, ''))} keyboardType="number-pad" placeholder="∞" />
            </View>
          </Row>
          <Checkbox checked={favoritesOnly} onChange={setFavoritesOnly}>
            <Text style={{ color: colors.text }}>Seulement ma liste de souhaits ⭐</Text>
          </Checkbox>
          {activeFilters > 0 ? (
            <Button
              title="Effacer les filtres"
              small
              variant="ghost"
              onPress={() => {
                setClub('ALL');
                setMinPrice('');
                setMaxPrice('');
                setFavoritesOnly(false);
              }}
            />
          ) : null}
        </View>
      ) : null}

      <Checkbox checked={availableOnly} onChange={setAvailableOnly}>
        <Text style={{ color: colors.text }}>Seulement les joueurs libres</Text>
      </Checkbox>

      <Row style={{ flexWrap: 'wrap', marginBottom: spacing.sm }}>
        <Text style={{ color: colors.muted, fontSize: 12 }}>Trier :</Text>
        {SORTS.map((s) => (
          <Chip key={s.value} label={s.label} selected={sort === s.value} onPress={() => changeSort(s.value)} />
        ))}
        <IconButton icon={asc ? '↑' : '↓'} label={asc ? 'Ordre croissant (toucher pour inverser)' : 'Ordre décroissant (toucher pour inverser)'} onPress={() => setAsc((a) => !a)} />
      </Row>

      {compare ? (
        <InfoBox>⚖️ Touche deux joueurs pour les comparer ({compare.length}/2).</InfoBox>
      ) : null}
      {compare && compare.length === 2 ? (
        <Button
          title="Comparer ces deux joueurs ⚖️"
          onPress={() => {
            router.push(`/compare/${leagueId}?a=${compare[0]}&b=${compare[1]}`);
            setCompare(null);
          }}
          style={{ marginBottom: spacing.sm }}
        />
      ) : null}

      {players.loading && !data ? <Loading /> : null}
      <ErrorText>{players.error}</ErrorText>
      {data ? (
        <Text style={{ color: colors.faint, fontSize: 12, marginBottom: spacing.xs }}>
          {data.total} joueur{data.total > 1 ? 's' : ''}
        </Text>
      ) : null}
      {data?.players.map((p) => (
        <PlayerRow
          key={p.id}
          p={p}
          mine={p.owner_member_id === myMemberId}
          selected={compare?.includes(p.id) ?? false}
          compareMode={compare !== null}
          onPress={() => {
            if (compare) toggleCompare(p.id);
            else if (!p.owner_team) onBid(p);
            else router.push(`/player/${leagueId}/${p.id}`);
          }}
          onStar={() => toggleFavorite(p)}
          onTrade={p.owner_member_id && p.owner_member_id !== myMemberId ? () => onProposeTrade(p) : undefined}
        />
      ))}
      {data && data.total > data.players.length ? (
        data.players.length < 200 ? (
          <Button title="Voir plus" variant="secondary" onPress={() => setLimit((l) => Math.min(l + 40, 200))} />
        ) : (
          <P muted>Affine ta recherche pour voir les autres joueurs.</P>
        )
      ) : null}
      {data?.total === 0 ? <P muted>{favoritesOnly ? 'Ta liste de souhaits est vide (ou aucun favori ne correspond). Touche ☆ pour en ajouter !' : 'Aucun joueur trouvé.'}</P> : null}
    </View>
  );
}

function PlayerRow({
  p,
  mine,
  selected,
  compareMode,
  onPress,
  onStar,
  onTrade,
}: {
  p: ScoutedPlayer;
  mine: boolean;
  selected: boolean;
  compareMode: boolean;
  onPress: () => void;
  onStar: () => void;
  onTrade?: () => void;
}) {
  const name = `${p.first_name} ${p.last_name}`;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={compareMode ? `Sélectionner ${name} pour la comparaison` : name}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: selected ? colors.cardAlt : colors.card,
          borderRadius: radius.md,
          padding: spacing.md,
          marginBottom: spacing.xs,
          borderWidth: 1,
          borderColor: selected ? colors.accent : p.my_bid ? colors.gold : colors.border,
        }}
      >
        <StarButton active={p.is_favorite} onPress={onStar} name={name} />
        <PlayerAvatar size={34} photo={p.photo} name={name} club={p.club} borderWidth={1} style={{ marginRight: spacing.sm }} />
        <View style={{ width: 38 }}>
          <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 12 }}>{p.position}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: colors.text, fontWeight: '600' }} numberOfLines={1}>
            {name}
          </Text>
          <Text style={{ color: colors.muted, fontSize: 12 }} numberOfLines={1}>
            {p.club}
            {p.owner_team ? (mine ? ' • dans ton effectif' : ` • chez ${p.owner_team}`) : ''}
            {p.my_bid ? ` • ta mise : ${p.my_bid}` : ''}
          </Text>
          <Row style={{ marginTop: 4, gap: spacing.xs }}>
            <LastRatings ratings={p.last_ratings} />
            {p.avg_rating != null ? (
              <Text style={{ color: colors.faint, fontSize: 11 }}>
                moy. {p.avg_rating.toFixed(1)} ({p.matches} m.)
              </Text>
            ) : null}
          </Row>
        </View>
        {onTrade && !compareMode ? (
          <View style={{ marginRight: spacing.sm }}>
            <IconButton icon="🤝" label={`Proposer un échange pour ${name}`} onPress={onTrade} />
          </View>
        ) : null}
        <View style={{ alignItems: 'flex-end', minWidth: 40 }}>
          <Text style={{ color: colors.gold, fontWeight: '800' }}>{p.price}</Text>
          {p.form != null ? <RatingChip rating={p.form} small /> : null}
        </View>
      </View>
    </Pressable>
  );
}
