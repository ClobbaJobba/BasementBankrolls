import type { Database } from './database.types';

type Tables = Database['public']['Tables'];

export type Profile = Tables['profiles']['Row'];

export type Group = Tables['groups']['Row'];
export type GroupRole = 'owner' | 'admin' | 'member';
export type SessionStarters = 'members' | 'admins';

export interface GroupMember {
  userId: string;
  role: GroupRole;
  joinedAt: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export type Session = Tables['sessions']['Row'];
export type SessionPlayer = Tables['session_players']['Row'];
export type BuyIn = Tables['buy_ins']['Row'];
export type FlipLogRow = Tables['flip_logs']['Row'];
export type GamePreset = Tables['game_presets']['Row'];
export type SessionResult = Tables['session_results']['Row'];
