// Types v0.4 « Mercato & échanges » (routes de server/src/routes/mercato2.ts).
import type { PlayerDetail, Position } from './types';

export type PlayerSort = 'price' | 'rating' | 'form' | 'name';

export interface ScoutedPlayer {
  id: number;
  first_name: string;
  last_name: string;
  club: string;
  position: Position;
  price: number;
  photo?: string | null;
  owner_member_id: number | null;
  owner_team: string | null;
  is_favorite: boolean;
  my_bid: number | null;
  matches: number;
  avg_rating: number | null;
  form: number | null;
  /** 3 dernières notes, la plus récente d'abord. */
  last_ratings: { gameweek: number; rating: number }[];
}

export interface PlayerSearchResult {
  total: number;
  offset: number;
  limit: number;
  players: ScoutedPlayer[];
}

export interface BudgetDetails {
  budget: number;
  initialBudget: number;
  committed: number;
  pendingBids: number;
  available: number;
  tradeCashOffered: number;
  rosterValue: number;
  rosterMarketValue: number;
  rosterSize: number;
  maxRoster: number;
  minToPlay: number;
  positions: { position: Position; count: number; pendingBids: number; recommended: number; missing: number }[];
}

export type TransferKind = 'auction' | 'release' | 'trade';

export interface TransferEntry {
  id: number;
  kind: TransferKind;
  player_id: number | null;
  first_name: string | null;
  last_name: string | null;
  club: string | null;
  position: Position | null;
  from_member_id: number | null;
  from_team: string | null;
  to_member_id: number | null;
  to_team: string | null;
  amount: number | null;
  trade_id: number | null;
  created_at: string;
}

export type TradeStatus = 'pending' | 'accepted' | 'refused' | 'cancelled' | 'expired';

export interface TradePlayer {
  player_id: number;
  from_member_id: number;
  first_name: string;
  last_name: string;
  club: string;
  position: Position;
  price: number;
}

export interface Trade {
  id: number;
  status: TradeStatus;
  created_at: string;
  resolved_at: string | null;
  message: string | null;
  /** > 0 : le proposeur verse cette somme ; < 0 : le destinataire la verse. */
  cash: number;
  from: { member_id: number; team_name: string };
  to: { member_id: number; team_name: string };
  /** Joueurs cédés par le proposeur. */
  offered: TradePlayer[];
  /** Joueurs cédés par le destinataire. */
  requested: TradePlayer[];
  mine: boolean;
  /** Pourquoi l'échange ne peut pas être conclu en l'état (null = réalisable). */
  problem: string | null;
  /** Réponse immédiate d'un bot. */
  reply?: string;
}

export interface TradesState {
  locked: boolean;
  received: Trade[];
  sent: Trade[];
  history: Trade[];
}

export interface ComparedPlayer extends PlayerDetail {
  extra: {
    last_ratings: { gameweek: number; rating: number }[];
    best_rating: number | null;
    avg_minutes: number | null;
    points_per_match: number | null;
    tries_per_match: number | null;
    conversions: number;
    penalties: number;
    drop_goals: number;
  };
}

export interface CompareResult {
  a: ComparedPlayer;
  b: ComparedPlayer;
}
