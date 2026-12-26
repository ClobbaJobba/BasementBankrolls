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
/** Who approved a number, for its line in Activity. Missing once their account is gone. */
export interface Approver {
  display_name: string;
}
export type SessionPlayer = Tables['session_players']['Row'] & { approver?: Approver | null };
export type BuyIn = Tables['buy_ins']['Row'] & {
  approver?: Approver | null;
  /** How it was paid, if marked. Only the player and whoever runs the session get to see it. */
  payment?: { paid_by: string; via?: string | null } | null;
};
export type PokerEdit = Tables['poker_edits']['Row'];
/** Someone helping the host run a live session. */
export interface Cohost {
  userId: string;
  name: string;
}
export type FlipLogRow = Tables['flip_logs']['Row'];
export type GamePreset = Tables['game_presets']['Row'];
/**
 * What you see of the other players' numbers. Always 'full' unless the group is discreet and
 * its owner picked less: 'ranks' is where everyone finished without amounts, 'own' only yours.
 */
export type MemberView = 'full' | 'ranks' | 'own';
export type SessionResult = Tables['session_results']['Row'];

/** How a session's money is handled: a bank pays out the cash-outs (the default), or no bank and losers pay winners after. */
export type MoneyMode = 'bank' | 'settle';
export const MONEY_MODES: readonly MoneyMode[] = ['bank', 'settle'];
export const moneyModeLabel = (m: MoneyMode) => (m === 'bank' ? 'Bank' : 'Settle up after');
