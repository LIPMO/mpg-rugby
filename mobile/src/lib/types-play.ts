// Types « Jouer » : Top 14, direct, pronos, duels express et jeux de comptoir — miroir du serveur.
import type { CardId, PlayerDetail, PlayerLine, Position, TeamResult } from './types';

// ---------- Top 14 ----------

export type RealStatus = 'scheduled' | 'live' | 'finished' | 'postponed';
export type Result = 'V' | 'N' | 'D';

export interface ClubSide {
  club: string;
  colors: [string, string];
  score: number | null;
  tries: number | null;
}

export interface RealMatch {
  id: number;
  gameweek: number;
  kickoff: string | null;
  status: RealStatus;
  home: ClubSide;
  away: ClubSide;
  ratings: 'composition réelle' | 'estimées' | null;
  edited: boolean;
  /** Date encore provisoire : la Ligue n'a pas fixé l'horaire. */
  provisional?: boolean;
}

export interface TableRow {
  rank: number;
  club: string;
  colors: [string, string];
  played: number;
  won: number;
  drawn: number;
  lost: number;
  bonus: number;
  pointsFor: number;
  pointsAgainst: number;
  points: number;
  form: Result[];
}

export interface Leader {
  id: number;
  first_name: string;
  last_name: string;
  club: string;
  position: Position;
  photo: string | null;
  value: number;
  matches?: number;
}

export interface RoundRef {
  number: number;
  label: string;
  kickoff: string;
  total: number;
  finished: number;
  state: 'played' | 'live' | 'upcoming';
}

export interface Top14 {
  available: boolean;
  season: string;
  totalRounds: number;
  current: number | null;
  rounds: RoundRef[];
  table: TableRow[];
  leaders: { tries: Leader[]; points: Leader[]; ratings: Leader[] };
  credits: string;
}

export interface Round {
  number: number;
  label: string;
  kickoff: string;
  closed: boolean;
  finished: number;
  total: number;
  /** Heure à laquelle les duels des ligues sont calculés. */
  duelsAt: string | null;
  matches: RealMatch[];
}

export interface SheetPlayer {
  id: number;
  first_name: string;
  last_name: string;
  position: Position;
  photo: string | null;
  started: number;
  minutes: number;
  rating: number;
  tries: number;
  conversions: number;
  penalties: number;
  drop_goals: number;
}

export interface RealMatchDetail extends RealMatch {
  home: ClubSide & { rank: number | null; form: Result[]; points: number; players: SheetPlayer[] };
  away: ClubSide & { rank: number | null; form: Result[]; points: number; players: SheetPlayer[] };
  credits: string;
}

export interface ClubPlayer {
  id: number;
  first_name: string;
  last_name: string;
  position: Position;
  price: number;
  nation: string | null;
  birth_date: string | null;
  caps: number | null;
  under20: number;
  arrived: number | null;
  previous_club: string | null;
  on_loan: number;
  unavailable: number;
  season_tries: number;
  season_points: number;
  photo: string | null;
  avg_rating: number | null;
  matches: number;
}

export interface ClubDetail {
  club: string;
  full: string;
  colors: [string, string];
  rank: number | null;
  row: Omit<TableRow, 'rank' | 'colors'> | null;
  players: ClubPlayer[];
  matches: RealMatch[];
  credits: string;
}

/** Fiche d'un joueur ouverte depuis le Top 14 (sans passer par une ligue). */
export type PlayerEverywhere = Omit<PlayerDetail, 'owner' | 'myBid'> & {
  leagues: { id: number; name: string; status: 'mercato' | 'season'; owner: { team: string; paid: number; mine: boolean } | null }[];
};

// ---------- Direct ----------

export interface LiveDuel {
  fixtureId: number;
  leagueId: number;
  league: string;
  gameweek: number;
  mine: 'home' | 'away';
  home: { team: string; score: number; waiting: number };
  away: { team: string; score: number; waiting: number };
  finished: number;
  total: number;
}

// ---------- Pronos ----------

export interface PronoMatch extends RealMatch {
  open: boolean;
  prono: { home: number; away: number; points: number | null } | null;
  crowd: { total: number; home: number; draw: number; away: number } | null;
  friends: { userId: number; username: string; home: number; away: number; points: number | null }[];
}

export interface PronoRound extends Omit<Round, 'matches'> {
  matches: PronoMatch[];
  scale: { result: number; margin: number; exact: number; marginGap: number };
  points: number;
}

export interface RankRow {
  rank: number;
  userId: number;
  username: string;
  points: number;
  me: boolean;
}

export interface PronoRanking {
  total: number;
  me: (RankRow & { played: number; good: number; exact: number }) | null;
  rows: (RankRow & { played: number; good: number; exact: number })[];
  leagues: { id: number; name: string }[];
}

// ---------- Duel express ----------

export type DuelLevel = 'facile' | 'normal' | 'costaud';
export type DuelOutcome = 'victoire' | 'nul' | 'défaite';

export interface DuelPlayer {
  id: number;
  first_name: string;
  last_name: string;
  position: Position;
  club: string;
  price: number;
  photo: string | null;
  form: number | null;
  played: number;
  rounds: number;
}

export interface DuelView {
  id: number;
  level: DuelLevel;
  stake: number;
  played: boolean;
  /** Révélée une fois le duel joué. */
  gameweek: number | null;
  opponent: { name: string; emoji: string; colors: [string, string] };
  squad: DuelPlayer[];
  suggestion: Record<string, number | null> | null;
  slots: Record<string, number | null> | null;
  card: CardId | null;
  outcome: DuelOutcome | null;
  points: number;
  result: MatchResult | null;
  ranked?: boolean;
  left?: number;
}

export interface MatchResult {
  home: TeamResult;
  away: TeamResult;
  homeTablePoints: number;
  awayTablePoints: number;
  winner: 'home' | 'away' | 'draw';
  bonuses: { home: string[]; away: string[] };
}

export interface DuelHub {
  available: boolean;
  levels: Record<DuelLevel, { points: number }>;
  /** Duels du jour qui comptent encore au classement. */
  left: number;
  me: { played: number; wins: number; draws: number; losses: number; points: number; streak: number; rank: number | null };
  pending: number | null;
  ranking: (RankRow & { wins: number; played: number })[];
  recent: {
    id: number;
    level: DuelLevel;
    opponent: string;
    emoji: string;
    myScore: number;
    botScore: number;
    outcome: DuelOutcome;
    points: number;
    gameweek: number;
    playedAt: string;
    sheet: boolean;
  }[];
}

// ---------- Jeux de comptoir ----------

export type GameId = 'transfo' | 'saucisson' | 'quiz';

export interface GamesHub {
  games: Record<GameId, { best: number | null; rank: number | null; players: number; leader: { username: string; score: number } | null }>;
}

export interface GameRanking {
  total: number;
  me: { rank: number; userId: number; username: string; score: number; me: boolean } | null;
  rows: { rank: number; userId: number; username: string; score: number; me: boolean }[];
}

export interface QuizQuestion {
  kind: 'club' | 'nom' | 'poste' | 'nation';
  text: string;
  player: { id: number; name: string; club: string; photo: string | null };
  choices: string[];
  answer: number;
}

export type { PlayerLine };
