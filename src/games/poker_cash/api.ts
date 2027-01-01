import { addKnownErrors, unwrap } from '../../api/rpc';
import type { BuyIn, PokerEdit, SessionPlayer } from '../../api/types';
import { supabase } from '../../lib/supabase';
import type { PaidBy } from './bank';
import { paymentsFor } from './settings';
import type { ChipCounts } from './chips';
import type { BankChange, PokerData } from './data';

addKnownErrors(['invalid_amount', 'session_ended', 'not_in_session', 'not_found', 'wrong_game', 'no_cash_out', 'already_approved', 'invalid_chips', 'buy_in_above_max', 'buy_in_below_min', 'own_numbers', 'invalid_paid_by', 'payment_not_accepted', 'session_not_live', 'invalid_settings', 'over_credit_limit', 'bank_changing', 'payments_not_confirmed', 'invalid_user', 'playing_elsewhere']);

/**
 * A session's buy-ins (with who approved each and, where you may see it, whether it's paid),
 * its corrections, which cash-outs were paid (where you may see it), and the bank changing hands.
 */
export async function loadPoker(sessionId: string): Promise<PokerData> {
  const [buyIns, edits, payouts, tabs, changes] = await Promise.all([
    supabase
      .from('buy_ins')
      .select('*, approver:profiles!buy_ins_approved_by_fkey(display_name), payment:buy_in_payments(paid_by)')
      .eq('session_id', sessionId)
      .order('created_at')
      .then(unwrap),
    supabase.from('poker_edits').select('*').eq('session_id', sessionId).order('created_at').then(unwrap),
    supabase.from('cash_out_payments').select('player_id').eq('session_id', sessionId).then(unwrap),
    supabase.rpc('session_tabs', { p_session: sessionId }).then(unwrap),
    supabase
      .from('bank_changes')
      .select('*, from:profiles!bank_changes_from_user_fkey(display_name), to:profiles!bank_changes_to_user_fkey(display_name)')
      .eq('session_id', sessionId)
      .neq('status', 'done')
      .then(unwrap),
  ]);
  const open = changes[0];
  return {
    buyIns: buyIns as BuyIn[],
    edits: edits as PokerEdit[],
    paidOut: payouts.map((p) => p.player_id),
    tabs: Object.fromEntries(tabs.map((t) => [t.player_id, { limit: t.limit_cents, past: t.past_cents, taken: t.taken_cents }])),
    bankChange: open
      ? {
          id: open.id,
          fromUser: open.from_user,
          fromName: open.from?.display_name ?? 'The bank',
          toUser: open.to_user,
          toName: open.to?.display_name ?? 'The new bank',
          cents: open.amount_cents,
          sent: open.via !== null,
          makeHost: open.make_host,
          status: open.status as BankChange['status'],
        }
      : null,
  };
}

/** The database's word for paid. Nothing tells it apart from cash: 'app' is the one the bank has to confirm. */
const dbPaidBy = (p: PaidBy) => (p === 'paid' ? 'app' : p);

/** A buy-in, with the chips handed out by colour when they were counted (they must be worth amountCents) and whether it's paid or owed if that's kept. */
export async function addBuyIn(playerId: string, amountCents: number, chipCounts?: ChipCounts | null, paidBy?: PaidBy | null): Promise<BuyIn> {
  return unwrap(
    await supabase.rpc('add_buy_in', {
      p_player: playerId,
      p_amount_cents: amountCents,
      ...(chipCounts ? { p_chip_counts: chipCounts } : {}),
      ...(paidBy ? { p_paid_by: dbPaidBy(paidBy) } : {}),
    }),
  );
}

/** Marks a buy-in as paid or owed, e.g. once a player settles what they owed. */
export async function setBuyInPaidBy(buyInId: string, paidBy: PaidBy): Promise<void> {
  unwrap(await supabase.rpc('set_buy_in_paid_by', { p_buy_in: buyInId, p_paid_by: dbPaidBy(paidBy) }));
}

/** Marks a cash-out as paid out, or not yet. Host and co-hosts only. */
export async function setCashOutPaid(playerId: string, paid: boolean): Promise<void> {
  unwrap(await supabase.rpc('set_cash_out_paid', { p_player: playerId, p_app_cents: (paid ? 0 : null) as number }));
}

/** Takes this much off a player's payout for what they owe from past games, in place of whatever was taken before. */
export async function takeFromPayout(playerId: string, cents: number): Promise<void> {
  unwrap(await supabase.rpc('take_from_payout', { p_player: playerId, p_amount_cents: cents }));
}

/** Lets players buy in on credit in a live session, or stops it. The host only. */
export async function setSessionCredit(sessionId: string, credit: boolean): Promise<void> {
  unwrap(await supabase.rpc('set_session_payments', { p_session: sessionId, p_payments: paymentsFor(credit) }));
}

/** Everyone's final chips at once, for closing the table: all of them are saved or none are. */
export async function setCashOuts(sessionId: string, cashOuts: { playerId: string; cents: number }[]): Promise<void> {
  unwrap(await supabase.rpc('set_cash_outs', { p_session: sessionId, p_cash_outs: cashOuts.map((c) => ({ player: c.playerId, cents: c.cents })) }));
}

/** Undoes a buy-in, or declines one that's waiting. It keeps its line in the activity, saying who did. */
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

/** Takes a cash-out back while the session is live, so the player is in the game again. */
export async function undoCashOut(playerId: string): Promise<void> {
  unwrap(await supabase.rpc('undo_cash_out', { p_player: playerId }));
}

/** The host approves a cash-out a player submitted. */
export async function approveCashOut(playerId: string): Promise<SessionPlayer> {
  return unwrap(await supabase.rpc('approve_cash_out', { p_player: playerId }));
}

/** The host approves every pending buy-in of one player (anyone but the bank, all but the payments waiting for the bank). Returns how many were approved. */
export async function approveBuyIns(playerId: string): Promise<number> {
  return unwrap(await supabase.rpc('approve_buy_ins', { p_player: playerId }));
}

/**
 * Answers waiting buy-ins, all of them or none: approves them, or says the money for ones said
 * to be paid never arrived, which leaves them counting but owed. Only the bank can answer those.
 */
export async function confirmBuyIns(buyInIds: string[], arrived: boolean): Promise<void> {
  unwrap(await supabase.rpc('confirm_buy_ins', { p_buy_ins: buyInIds, p_arrived: arrived }));
}

/**
 * Hands the bank to someone else. Once anyone has bought in, they only become the bank when they
 * say the money arrived. The bank or the host can ask, and only the host can give them the host too.
 */
export async function changeBank(sessionId: string, change: { to: string; cents: number; sent: boolean; makeHost: boolean }): Promise<void> {
  unwrap(
    await supabase.rpc('change_bank', {
      p_session: sessionId,
      p_to: change.to,
      p_amount_cents: change.cents,
      ...(change.sent ? { p_via: 'app' } : {}),
      ...(change.makeHost ? { p_make_host: true } : {}),
    }),
  );
}

/** The new bank's answer: the money is here (done), it isn't yet, or they'd rather not. */
export async function answerBankChange(changeId: string, answer: 'done' | 'not_arrived' | 'declined'): Promise<void> {
  unwrap(await supabase.rpc('answer_bank_change', { p_change: changeId, p_answer: answer }));
}

/** Calls off a change of bank, or clears one that was declined. */
export async function cancelBankChange(changeId: string): Promise<void> {
  unwrap(await supabase.rpc('cancel_bank_change', { p_change: changeId }));
}
