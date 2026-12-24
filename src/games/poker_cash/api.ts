import { addKnownErrors, unwrap } from '../../api/rpc';
import type { BuyIn, SessionPlayer } from '../../api/types';
import { supabase } from '../../lib/supabase';
import type { ChipCounts } from './chips';

addKnownErrors(['invalid_amount', 'session_ended', 'not_in_session', 'not_found', 'wrong_game', 'no_cash_out', 'already_approved', 'invalid_chips', 'buy_in_above_max', 'buy_in_below_min']);

export async function loadBuyIns(sessionId: string): Promise<BuyIn[]> {
  return unwrap(await supabase.from('buy_ins').select('*').eq('session_id', sessionId).order('created_at'));
}

/** A buy-in, with the chips handed out by colour when they were counted (they must be worth amountCents). */
export async function addBuyIn(playerId: string, amountCents: number, chipCounts?: ChipCounts | null): Promise<BuyIn> {
  return unwrap(
    await supabase.rpc('add_buy_in', { p_player: playerId, p_amount_cents: amountCents, ...(chipCounts ? { p_chip_counts: chipCounts } : {}) }),
  );
}

export async function removeBuyIn(buyInId: string): Promise<void> {
  unwrap(await supabase.rpc('remove_buy_in', { p_buy_in: buyInId }));
}

/**
 * Submit a player's cash-out (what their chips were worth), with the chips by colour when
 * they were counted. A player's own needs the host's approval; the host's counts as approved.
 */
export async function setCashOut(playerId: string, amountCents: number, chipCounts?: ChipCounts | null): Promise<SessionPlayer> {
  return unwrap(
    await supabase.rpc('set_cash_out', { p_player: playerId, p_amount_cents: amountCents, ...(chipCounts ? { p_chip_counts: chipCounts } : {}) }),
  );
}

/** The host approves a cash-out a player submitted. */
export async function approveCashOut(playerId: string): Promise<SessionPlayer> {
  return unwrap(await supabase.rpc('approve_cash_out', { p_player: playerId }));
}

/** The host approves every pending buy-in of one player. Returns how many were approved. */
export async function approveBuyIns(playerId: string): Promise<number> {
  return unwrap(await supabase.rpc('approve_buy_ins', { p_player: playerId }));
}
