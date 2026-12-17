// Types de la zone « Stats, records & saisons » (v0.4).
import type { Position, Standing } from './types';

export interface TeamOfWeekPlayer {
  slot: number;
  playerId: number;
  name: string;
  position: Position;
  club: string | null;
  photo?: string | null;
  team: string;
  memberId: number | null;
  points: number;
  rating: number | null;
  realTries: number;
  virtualTry: boolean;
}

export interface TeamOfWeek {
  gameweeks: number[];
  gameweek: number | null;
  players: TeamOfWeekPlayer[];
  total: number;
}

export interface RankingHistory {
  gameweeks: number[];
  teamCount: number;
  myMemberId: number;
  teams: { member_id: number; team_name: string; ranks: number[]; points: number[] }[];
}

export interface LeagueRecords {
  bestScore: { team: string; score: number; gameweek: number; fixtureId: number } | null;
  biggestWin: { winner: string; loser: string; score: string; margin: number; gameweek: number; fixtureId: number } | null;
  bestPlayerMatch: { name: string; playerId: number; team: string; points: number; rating: number | null; gameweek: number; fixtureId: number } | null;
  longestWinStreak: { team: string; memberId: number; count: number; fromGameweek: number; toGameweek: number } | null;
  mostTries: { team: string; tries: number; realTries: number; virtualTries: number; gameweek: number; fixtureId: number } | null;
}

export interface LeaderRow {
  playerId: number;
  name: string;
  position: Position | null;
  team: string;
  points: number;
  appearances: number;
  averageRating: number;
  realTries: number;
  virtualTries: number;
  mvps: number;
}

export interface Leaders {
  minMatchesForRating: number;
  scorers: LeaderRow[];
  realTries: LeaderRow[];
  virtualTries: LeaderRow[];
  ratings: LeaderRow[];
  mvps: LeaderRow[];
}

export type Outcome = 'V' | 'N' | 'D';

export interface ManagerMatch {
  fixtureId: number;
  gameweek: number;
  opponent: string;
  scored: number;
  conceded: number;
  outcome: Outcome;
}

export interface ManagerStat {
  member_id: number;
  team_name: string;
  username: string | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  form: Outcome[];
  streak: { outcome: Outcome; count: number } | null;
  averageFor: number;
  averageAgainst: number;
  best: ManagerMatch | null;
  worst: ManagerMatch | null;
}

export interface ManagerStats {
  myMemberId: number;
  managers: ManagerStat[];
}

export interface ArchivedSeason {
  season: number;
  champion: { memberId: number | null; team: string; username: string | null; points: number | null } | null;
  startGameweek: number | null;
  endGameweek: number | null;
  archivedAt: string;
  standings: (Standing & { rank: number })[];
  leaders: Leaders;
  records: LeagueRecords;
}

export interface SeasonHistory {
  currentSeason: number;
  canStartNewSeason: boolean;
  seasons: ArchivedSeason[];
  hallOfFame: { name: string; username: string | null; teams: string[]; titles: number; seasons: number[] }[];
}
