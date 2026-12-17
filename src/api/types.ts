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

/** How a session's money is handled: a bank pays out the cash-outs (the default), or no bank and losers pay winners after. */
export type MoneyMode = 'bank' | 'settle';
export const MONEY_MODES: readonly MoneyMode[] = ['bank', 'settle'];
export const moneyModeLabel = (m: MoneyMode) => (m === 'bank' ? 'Bank' : 'Settle up after');
