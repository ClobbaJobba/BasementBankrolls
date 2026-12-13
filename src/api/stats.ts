import { supabase } from '../lib/supabase';
import type { DateWindow } from '../lib/time';
import { unwrap } from './rpc';

/** One row per player per game type, straight from the database. */
export interface LeaderboardDbRow {
  user_id: string | null;
  display_name: string;
  sessions_played: number;
  game_kind: string;
  result_cents: number;
}

export async function getGroupLeaderboard(groupId: string, window: DateWindow): Promise<LeaderboardDbRow[]> {
  return unwrap(
    await supabase.rpc('group_leaderboard', {
      p_group: groupId,
      ...(window.from ? { p_from: window.from.toISOString() } : {}),
      ...(window.to ? { p_to: window.to.toISOString() } : {}),
    }),
  );
}

export interface MyTotalsDbRow {
  group_id: string;
  group_name: string;
  currency: string;
  game_kind: string;
  result_cents: number;
  /** True for results from your personal logs (outside groups). */
  is_personal: boolean;
}

/** Which results the Bankroll shows: everything, only groups, or only personal logs. */
export type BankrollSource = 'all' | 'groups' | 'personal';

export function filterBySource(rows: MyTotalsDbRow[], source: BankrollSource): MyTotalsDbRow[] {
  if (source === 'all') return rows;
  return rows.filter((r) => r.is_personal === (source === 'personal'));
}

/** The signed-in user's results per group and game type. */
/** Your results per group and game. Limit to sessions that ended in [from, to) with ISO times. */
export async function getMyTotals(range: { from?: string; to?: string } = {}): Promise<MyTotalsDbRow[]> {
  return unwrap(
    await supabase.rpc('my_totals', {
      ...(range.from ? { p_from: range.from } : {}),
      ...(range.to ? { p_to: range.to } : {}),
    }),
  );
}
