import { addKnownErrors, unwrap } from '../../api/rpc';
import type { FlipRow } from '../../api/types';
import { supabase } from '../../lib/supabase';

addKnownErrors(['invalid_flip', 'invalid_amount', 'session_ended', 'not_found', 'wrong_game', 'not_in_session']);

export async function loadFlips(sessionId: string): Promise<FlipRow[]> {
  return unwrap(await supabase.from('flips').select('*').eq('session_id', sessionId).order('created_at'));
}

export async function recordFlip(flip: {
  sessionId: string;
  playerA: string;
  playerB: string;
  amountCents: number;
  winner: string;
}): Promise<FlipRow> {
  return unwrap(
    await supabase.rpc('record_flip', {
      p_session: flip.sessionId,
      p_player_a: flip.playerA,
      p_player_b: flip.playerB,
      p_amount_cents: flip.amountCents,
      p_winner: flip.winner,
    }),
  );
}

export async function deleteFlip(flipId: string): Promise<void> {
  unwrap(await supabase.rpc('delete_flip', { p_flip: flipId }));
}

/** Leave a flips session (there's nothing to cash out), so you can join another one. */
export async function leaveSession(sessionId: string): Promise<void> {
  unwrap(await supabase.rpc('leave_session', { p_session: sessionId }));
}
