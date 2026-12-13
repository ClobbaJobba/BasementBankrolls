import { addKnownErrors, unwrap } from '../../api/rpc';
import type { FlipLogRow } from '../../api/types';
import { supabase } from '../../lib/supabase';

addKnownErrors(['invalid_amount', 'invalid_times', 'need_two_players', 'not_in_group', 'invalid_winner', 'not_found', 'log_only']);

/** A flip's price and winner (null for an old flips session from before flips were logs). */
export async function loadFlipLog(sessionId: string): Promise<FlipLogRow | null> {
  return unwrap(await supabase.from('flip_logs').select('*').eq('session_id', sessionId).maybeSingle());
}

export interface FlipEntry {
  groupId: string;
  priceCents: number;
  /** User ids of everyone in the flip. */
  playerUserIds: string[];
  winnerUserId: string;
  playedAt: Date;
  name: string;
}

/** Logs a new flip (sessionId null) or saves changes to one. Returns its session id. */
export async function saveFlip(sessionId: string | null, flip: FlipEntry): Promise<string> {
  return unwrap(
    await supabase.rpc('save_flip', {
      p_session: sessionId as string,
      p_group: flip.groupId,
      p_price_cents: flip.priceCents,
      p_players: flip.playerUserIds,
      p_winner: flip.winnerUserId,
      p_played_at: flip.playedAt.toISOString(),
      p_name: flip.name.trim(),
    }),
  );
}
