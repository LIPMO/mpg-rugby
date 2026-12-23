export type Position = 'PIL' | 'TAL' | '2L' | '3L' | 'DM' | 'DO' | 'CEN' | 'AIL' | 'ARR';
export type CardId = 'chistera' | 'bus' | 'carton_orange' | 'coaching_50' | 'troisieme_mi_temps';

export interface User {
  id: number;
  mustChangePassword?: boolean;
  username: string;
  created_at: string;
  role?: 'admin' | 'modo' | 'membre';
  permissions?: string[];
  mutedUntil?: string | null;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface League {
  id: number;
  name: string;
  invite_code: string;
  owner_id: number | null;
  status: 'mercato' | 'season' | 'finished';
  max_members: number;
  budget: number;
  cards_per_season: number;
  mercato_round: number;
  start_gameweek: number | null;
  /** Ligue visible dans la liste des ligues ouvertes. */
  is_open?: number;
  /** Mercato à horloge : durée d'un tour en heures (0 = clôture par le président) et fin du tour en cours. */
  mercato_hours?: number;
  mercato_deadline?: string | null;
  team_name?: string;
  member_count?: number;
}

export interface Gameweek {
  number: number;
  label: string;
  first_kickoff: string;
  closed_at: string | null;
}

export interface Standing {
  member_id: number;
  team_name: string;
  username: string | null;
  is_bot?: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points_for: number;
  points_against: number;
  tries_for: number;
  bonus: number;
  table_points: number;
}

export interface LeagueDetail {
  league: League & { is_owner: boolean; total_rounds: number | null };
  me: { id: number; team_name: string; budget_remaining: number };
  members: { id: number; team_name: string; username: string | null; roster_size: number; is_owner: number; is_bot?: number }[];
  standings: Standing[];
  nextGameweek: Gameweek | null;
  pendingGameweeks: number[];
  lastMessageId: number;
}

export interface Player {
  id: number;
  first_name: string;
  last_name: string;
  club: string;
  position: Position;
  price: number;
  /** Chemin de la photo sur le serveur (/photos/...) ou null : voir PlayerAvatar. */
  photo?: string | null;
  owner_member_id?: number | null;
  owner_team?: string | null;
}

export interface Bid {
  id: number;
  player_id: number;
  amount: number;
  round: number;
  status: 'pending' | 'won' | 'lost';
  photo?: string | null;
  first_name: string;
  last_name: string;
  club: string;
  position: Position;
  price: number;
}

export interface MercatoState {
  round: number;
  budget: number;
  committed: number;
  available: number;
  rosterSize: number;
  maxRoster: number;
  myBids: Bid[];
  lastRound: number | null;
  lastResults: { amount: number; status: string; first_name: string; last_name: string; position: Position; club: string; team_name: string }[];
  bidders: { team_name: string; n: number; is_bot?: number }[];
  /** Fin du tour en cours si la ligue est à horloge. */
  deadline?: string | null;
  hours?: number;
}

export interface RosterPlayer {
  id: number;
  first_name: string;
  last_name: string;
  club: string;
  position: Position;
  base_price?: number;
  paid?: number;
  photo?: string | null;
  price?: number;
  unavailable?: boolean;
  /** Note moyenne et matchs joués sur les cinq dernières journées. */
  form?: number | null;
  played?: number;
  rounds?: number;
  /** Le vrai match de son club dans la journée affichée. */
  match?: { opponent: string; home: boolean; kickoff: string | null; status: string; score: [number, number] | null } | null;
}

export interface CardInfo {
  id: CardId;
  name: string;
  description: string;
  remaining: number;
  total: number;
}

export interface LineupState {
  gameweek: Gameweek;
  locked: boolean;
  leagueGameweeks: number[];
  slots: Record<string, number | null>;
  card: CardId | null;
  inherited: boolean;
  /** Rien d'enregistré : le jeu propose une compo de départ. */
  suggested?: boolean;
  roster: RosterPlayer[];
  cards: CardInfo[];
  fixture: { id: number; home_member_id: number; away_member_id: number; home_team: string; away_team: string } | null;
}

export interface Fixture {
  id: number;
  round: number;
  gameweek: number;
  status: 'scheduled' | 'played';
  home_member_id: number | null;
  away_member_id: number | null;
  home_team: string;
  away_team: string;
  home_score: number | null;
  away_score: number | null;
  home_tries: number | null;
  away_tries: number | null;
  home_points: number | null;
  away_points: number | null;
  first_kickoff: string;
}

export interface PlayerLine {
  slot: number;
  playerId: number | null;
  name: string;
  position: Position | null;
  photo?: string | null;
  club?: string | null;
  substitute: boolean;
  replacedReason: 'absent' | 'note' | null;
  played: boolean;
  baseRating: number | null;
  rating: number | null;
  cartonOrange: boolean;
  realTries: number;
  virtualTry: boolean;
  kickPoints: number;
  doubled: boolean;
  points: number;
  /** En direct : son match n'est pas encore terminé. */
  waiting?: boolean;
}

export interface TeamResult {
  score: number;
  realTries: number;
  virtualTries: number;
  tries: number;
  defenseAverage: { AV: number; TQ: number };
  cardPlayed: CardId | null;
  cardCancelled: boolean;
  players: PlayerLine[];
}

export interface FixtureDetail {
  id: number;
  round: number;
  gameweek: number;
  status: 'scheduled' | 'played';
  first_kickoff: string;
  revealed: boolean;
  home: { member_id: number | null; team: string; score: number | null; points: number | null };
  away: { member_id: number | null; team: string; score: number | null; points: number | null };
  result: {
    home: TeamResult;
    away: TeamResult;
    homeTablePoints: number;
    awayTablePoints: number;
    winner: 'home' | 'away' | 'draw';
    bonuses: { home: string[]; away: string[] };
  } | null;
  preview: {
    home: { card: CardId | null; slots: Record<string, string | null> } | null;
    away: { card: CardId | null; slots: Record<string, string | null> } | null;
  } | null;
  live?: {
    home: TeamResult;
    away: TeamResult;
    waiting: { home: number; away: number };
    finished: number;
    total: number;
  } | null;
}

export interface LeagueSummary extends League {
  team_name: string;
  member_count: number;
  next_match: { gameweek: number; first_kickoff: string; opponent: string; lineup_saved: boolean } | null;
  pending_bids: number;
  last_message_id: number;
  rank: number | null;
}

export interface Message {
  id: number;
  kind: 'chat' | 'system';
  body: string;
  created_at: string;
  member_id: number | null;
  team_name: string | null;
  username: string | null;
  mine: boolean;
}

export interface PlayerDetail {
  player: Player & { active: number; unavailable?: number; photo_credit?: string | null; birth_date?: string | null; nation?: string | null; caps?: number | null };
  estimated?: boolean;
  owner: { member_id: number; team_name: string; paid: number; mine: boolean } | null;
  myBid: { id: number; amount: number } | null;
  summary: { matches: number; averageRating: number | null; form: number | null; tries: number; points: number; minutes: number };
  next?: { matchId: number; gameweek: number; kickoff: string | null; opponent: string; home: boolean } | null;
  history: PlayerHistoryRow[];
}

export interface PlayerHistoryRow {
  gameweek: number;
  label: string;
  minutes: number;
  rating: number;
  tries: number;
  conversions: number;
  penalties: number;
  drop_goals: number;
  points: number;
  estimated?: boolean;
  match?: { opponent: string; home: boolean; score: [number, number] | null } | null;
}

export interface StatPlayer {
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

export interface LeagueStats {
  gameweeksPlayed: number;
  topScorers: StatPlayer[];
  topRated: StatPlayer[];
  virtualKings: StatPlayer[];
  mvps: { gameweek: number; name: string; team: string; points: number; rating: number; playerId: number }[];
  records: {
    bestScore: { team: string; score: number; gameweek: number; fixtureId: number } | null;
    biggestWin: { winner: string; loser: string; score: string; margin: number; gameweek: number; fixtureId: number } | null;
    mostTries: { team: string; tries: number; gameweek: number; fixtureId: number } | null;
  };
}
