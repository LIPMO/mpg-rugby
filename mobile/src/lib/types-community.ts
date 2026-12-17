// Types de la communauté : Le Bar (chat général), potes, messages privés, profils, modération.

export type Role = 'admin' | 'modo' | 'membre';
export type FriendState = 'none' | 'friends' | 'incoming' | 'outgoing';

export interface ChatUser {
  id: number;
  username: string;
  role: Role;
  photoUrl?: string | null;
}

export interface Reaction {
  emoji: string;
  count: number;
  mine: boolean;
}

export interface BarMessage {
  id: number;
  user: ChatUser | null;
  text: string;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  replyTo: { id: number; username: string; text: string } | null;
  reactions: Reaction[];
}

export interface BarPage {
  messages: BarMessage[];
  online: number;
  /** Salon fermé par le staff (lecture seule pour les membres). */
  closed?: boolean;
  closedMessage?: string | null;
  /** Mode lent : secondes minimum entre deux messages d'un membre. */
  slowModeSeconds?: number;
}

export interface Conversation {
  user: { id: number; username: string; role: Role; online: boolean };
  lastMessage: { text: string; createdAt: string; fromMe: boolean } | null;
  unread: number;
}

export interface DirectMessage {
  id: number;
  fromMe: boolean;
  text: string;
  createdAt: string;
  readAt: string | null;
}

export interface Friend {
  id: number;
  username: string;
  role: Role;
  online: boolean;
  lastSeen: string | null;
}

export interface FriendsData {
  friends: Friend[];
  incoming: { id: number; from: { id: number; username: string }; createdAt: string }[];
  outgoing: { id: number; to: { id: number; username: string }; createdAt: string }[];
}

export interface DirectoryUser {
  id: number;
  username: string;
  role: Role;
  online: boolean;
  friend: FriendState;
}

export interface PublicProfile {
  id: number;
  username: string;
  role: Role;
  createdAt: string;
  online: boolean;
  lastSeen: string | null;
  friend: FriendState;
  blocked?: boolean;
  stats: { leagues: number; wins: number; draws: number; losses: number; points: number; titles: number; messages: number };
  leagues: { id: number; name: string }[];
}

export interface CommunitySummary {
  dmUnread: number;
  friendRequests: number;
  chatUnread: number;
}

export interface Report {
  id: number;
  reason: string;
  createdAt: string;
  reporter: { id: number; username: string } | null;
  message: { id: number; text: string; user: { id: number; username: string } | null } | null;
}

export const REACTIONS = ['🍻', '🌭', '🏉', '🔥', '😂', '👏'] as const;
