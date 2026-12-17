// Types « Compo & matchs » (v0.4) — miroir de server/src/services/matchs.ts.
import type { CardId } from './types';

export interface LineupTemplate {
  id: number;
  name: string;
  slots: Record<string, number | null>;
  /** joueurs du modèle qui ne sont plus dans l'effectif */
  missing: number;
  updated_at: string;
}

export interface LineupWarning {
  code: 'empty_slots' | 'bench_incomplete' | 'unavailable' | 'bench_forwards' | 'bench_backs';
  message: string;
}

export interface HeadToHead {
  team: string;
  opponent: string;
  wins: number;
  draws: number;
  losses: number;
  matches: { fixture_id: number; gameweek: number; round: number; for: number; against: number; result: 'V' | 'N' | 'D' }[];
}

export interface LineupInsights {
  gameweek: number;
  lockAt: string;
  locked: boolean;
  serverNow: string;
  unavailable: { id: number; reason: string | null }[];
  fixtureId: number | null;
  opponent: { member_id: number; team: string; lineupSaved: boolean } | null;
  headToHead: HeadToHead | null;
}

export const REACTIONS = ['🔥', '😂', '😱', '👏', '🍺'] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface Reactions {
  counts: Record<Reaction, number>;
  mine: Reaction | null;
}

export type Side = 'home' | 'away';

export interface MatchStory {
  motm: { side: Side; slot: number; playerId: number | null; name: string; points: number; rating: number | null } | null;
  substitutions: { side: Side; slot: number; out: string; in: string; reason: 'absent' | 'note'; outRating: number | null; inRating: number | null; text: string }[];
  virtualTries: { side: Side; slot: number; name: string; rating: number; opponentDefense: number; text: string }[];
  cards: { side: Side; card: CardId | null; cancelled: boolean; text: string }[];
}

export interface FixtureExtras {
  lineupStatus: { home: boolean; away: boolean } | null;
  headToHead: HeadToHead | null;
  story: MatchStory | null;
  reactions: Reactions | null;
}
