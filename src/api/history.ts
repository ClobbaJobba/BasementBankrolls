import type { ResultsByGame } from '../games/types';
import { supabase } from '../lib/supabase';
import { toApiError, unwrap } from './rpc';

/** One finished session someone played in a group. */
export interface HistoryNight {
  sessionId: string;
  title: string;
  startedAt: string;
  endedAt: string;
  /** Their result in each game played that session, in cents. */
  results: ResultsByGame;
  /** Each game's own details, for its `postStats` (poker: buy-ins and cash-out). */
  details: Record<string, Record<string, number | null>>;
}

/** Every finished session a member or guest played in a group, newest first. */
export async function getHistory(groupId: string, who: { userId: string } | { guestId: string }): Promise<HistoryNight[]> {
  const rows = unwrap(
    await supabase.rpc('member_history', { p_group: groupId, ...('userId' in who ? { p_user: who.userId } : { p_guest: who.guestId }) }),
  );
  return rows.map((r) => ({
    sessionId: r.session_id,
    title: r.title,
    startedAt: r.started_at,
    endedAt: r.ended_at,
    results: (r.results ?? {}) as ResultsByGame,
    details: (r.details ?? {}) as HistoryNight['details'],
  }));
}

/** How many sessions the group has finished, to say how many of them someone was at. */
export async function countFinishedSessions(groupId: string): Promise<number> {
  const { count, error } = await supabase.from('sessions').select('id', { count: 'exact', head: true }).eq('group_id', groupId).eq('status', 'ended');
  if (error) throw toApiError(error);
  return count ?? 0;
}
