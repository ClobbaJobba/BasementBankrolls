import { addKnownErrors, unwrap } from '../../api/rpc';
import type { BuyIn, PokerEdit, SessionPlayer } from '../../api/types';
import { supabase } from '../../lib/supabase';
import type { PaidBy } from './bank';
import type { ChipCounts } from './chips';
import type { PokerData } from './data';

addKnownErrors(['invalid_amount', 'session_ended', 'not_in_session', 'not_found', 'wrong_game', 'no_cash_out', 'already_approved', 'invalid_chips', 'buy_in_above_max', 'buy_in_below_min', 'own_numbers', 'invalid_paid_by']);

/**
 * A session's buy-ins (with who approved each and, where you may see it, how it was paid),
 * its corrections, and the bank's starting cash (null when it isn't set, or isn't yours to see).
 */
export async function loadPoker(sessionId: string): Promise<PokerData> {
  const [buyIns, edits, bank] = await Promise.all([
    supabase
      .from('buy_ins')
      .select('*, approver:profiles!buy_ins_approved_by_fkey(display_name), payment:buy_in_payments(paid_by)')
      .eq('session_id', sessionId)
      .order('created_at')
      .then(unwrap),
    supabase.from('poker_edits').select('*').eq('session_id', sessionId).order('created_at').then(unwrap),
    supabase.from('session_banks').select('float_cents').eq('session_id', sessionId).then(unwrap),
  ]);
  return { buyIns: buyIns as BuyIn[], edits: edits as PokerEdit[], floatCents: bank[0]?.float_cents ?? null };
}

/** A buy-in, with the chips handed out by colour when they were counted (they must be worth amountCents) and how it was paid if that's kept. */
export async function addBuyIn(playerId: string, amountCents: number, chipCounts?: ChipCounts | null, paidBy?: PaidBy | null): Promise<BuyIn> {
  return unwrap(
    await supabase.rpc('add_buy_in', {
      p_player: playerId,
      p_amount_cents: amountCents,
      ...(chipCounts ? { p_chip_counts: chipCounts } : {}),
      ...(paidBy ? { p_paid_by: paidBy } : {}),
    }),
  );
}

/** Marks how a buy-in was paid, e.g. once a player settles what they owed. */
export async function setBuyInPaidBy(buyInId: string, paidBy: PaidBy): Promise<void> {
  unwrap(await supabase.rpc('set_buy_in_paid_by', { p_buy_in: buyInId, p_paid_by: paidBy }));
}

/** The cash the bank started with (null forgets it). Host and co-hosts only. */
export async function setBankFloat(sessionId: string, cents: number | null): Promise<void> {
  unwrap(await supabase.rpc('set_bank_float', { p_session: sessionId, p_float_cents: cents }));
}

/** Everyone's final chips at once, for closing the table: all of them are saved or none are. */
export async function setCashOuts(sessionId: string, cashOuts: { playerId: string; cents: number }[]): Promise<void> {
  unwrap(await supabase.rpc('set_cash_outs', { p_session: sessionId, p_cash_outs: cashOuts.map((c) => ({ player: c.playerId, cents: c.cents })) }));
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
