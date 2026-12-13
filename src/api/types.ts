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
