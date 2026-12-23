// Types de l'expérience de l'appli (notifications, recherche, échéances, calendrier).
import type { Position } from './types';

export interface InboxItem {
  id: number;
  league_id: number | null;
  league_name: string | null;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  created_at: string;
  read_at: string | null;
}

export interface InboxPage {
  items: InboxItem[];
  unread: number;
  hasMore: boolean;
}

export interface SearchPlayer {
  id: number;
  first_name: string;
  last_name: string;
  club: string;
  position: Position;
  price: number;
  photo?: string | null;
  owner_team: string | null;
}

export interface SearchLeague {
  id: number;
  name: string;
  status: 'mercato' | 'season' | 'finished';
  team_name: string;
}

export interface SearchResult {
  query: string;
  leagueId: number | null;
  players: SearchPlayer[];
  leagues: SearchLeague[];
}

export interface Deadline {
  kind: 'lineup' | 'mercato' | 'close';
  leagueId: number;
  leagueName: string;
  at: string;
  title: string;
  gameweek?: number;
  link: string;
}

export interface CalendarGameweek {
  number: number;
  label: string;
  firstKickoff: string;
  closedAt: string | null;
  status: 'upcoming' | 'live' | 'played';
  inLeague: boolean;
  match: {
    fixtureId: number;
    round: number;
    home: boolean;
    opponent: string;
    played: boolean;
    myScore: number | null;
    opponentScore: number | null;
    result: 'W' | 'L' | 'D' | null;
    lineupSaved: boolean;
  } | null;
}

export interface LeagueCalendar {
  league: { id: number; name: string; status: 'mercato' | 'season' | 'finished' };
  nextGameweek: number | null;
  gameweeks: CalendarGameweek[];
}
