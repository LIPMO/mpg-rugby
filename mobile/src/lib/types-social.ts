// Types du Comptoir v0.4 (réactions, réponses, sondages), des écussons et des profils managers.
import type { Message } from './types';

export const REACTIONS = ['👍', '😂', '🔥', '🍺', '😱', '❤️'] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface ReactionCount {
  emoji: Reaction;
  count: number;
  mine: boolean;
}

export interface PollView {
  id: number;
  question: string;
  options: { label: string; votes: number }[];
  total: number;
  myVote: number | null;
  closed: boolean;
  isAuthor: boolean;
}

export interface SocialMessage extends Message {
  badge_emoji: string | null;
  badge_color1: string | null;
  badge_color2: string | null;
  reply_to_id: number | null;
  poll_id: number | null;
  reactions: ReactionCount[];
  reply_to: { id: number; body: string; team_name: string | null } | null;
  poll: PollView | null;
}

export interface TeamIdentity {
  member_id: number;
  team_name: string;
  badge_emoji: string | null;
  badge_color1: string | null;
  badge_color2: string | null;
  motto: string | null;
}

export interface BadgeInfo {
  code: string;
  emoji: string;
  label: string;
  description: string;
  earned_at: string | null;
  gameweek: number | null;
}

export interface RecentResult {
  fixtureId: number;
  gameweek: number;
  opponentId: number | null;
  opponent: string;
  scoreFor: number;
  scoreAgainst: number;
  triesFor: number;
  tablePoints: number;
  result: 'V' | 'N' | 'D';
  bonuses: string[];
}

export interface ManagerProfile {
  member: {
    id: number;
    team_name: string;
    username: string | null;
    joined_at: string;
    is_owner: boolean;
    is_me: boolean;
    badge_emoji: string | null;
    badge_color1: string | null;
    badge_color2: string | null;
    motto: string | null;
  };
  rank: number | null;
  teams: number;
  record: {
    played: number;
    won: number;
    drawn: number;
    lost: number;
    table_points: number;
    points_for: number;
    points_against: number;
    tries_for: number;
    bonus: number;
  } | null;
  streak: { result: 'V' | 'N' | 'D'; count: number } | null;
  bestPlayer: { playerId: number; name: string; points: number; matches: number } | null;
  messages: number;
  badges: BadgeInfo[];
  recentResults: RecentResult[];
}
