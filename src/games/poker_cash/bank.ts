import type { BuyIn } from '../../api/types';
import type { PlayerTab } from './data';
import type { PokerPlayerLine, PokerSummary } from './summary';

/** A buy-in is paid, or owed to the bank (on credit). The app doesn't ask how it was paid. */
export type PaidBy = 'paid' | 'owed';

/** Whether this buy-in is paid or owed, or null if it isn't marked (or isn't yours to see). */
export function paidByOf(b: BuyIn): PaidBy | null {
  // The database says 'app' for paid; older buy-ins can say 'cash'. Both are just paid.
  const by = b.payment?.paid_by;
  return !by ? null : by === 'owed' ? 'owed' : 'paid';
}

/**
 * Said to be paid, but the bank hasn't seen the money arrive. It counts like any other
 * buy-in; only the bank can confirm it, and the session can't end until they do.
 */
export function isUnconfirmed(b: BuyIn): boolean {
  // An older cash buy-in is approved by the host instead, so not those.
  return !b.approved && b.payment?.paid_by === 'app';
}

/** What a player still owes the bank for buy-ins, before any cash-out. */
export function owedOn(buyIns: BuyIn[]): number {
  return total(buyIns.filter((b) => paidByOf(b) === 'owed'));
}

/** Squares a cash-out with what's owed: the bank pays out the rest, or some is still owed. */
export function cashOutWithDebt(cashOut: number, owed: number): { pay: number; stillOwes: number } {
  return { pay: Math.max(0, cashOut - owed), stillOwes: Math.max(0, owed - cashOut) };
}

interface Owed {
  line: PokerPlayerLine;
  cents: number;
}

export interface Bank {
  /** Buy-ins paid to the bank. One nobody marked counts as paid. */
  inCents: number;
  /** Payouts marked as paid. */
  outCents: number;
  /** Payouts the bank still has to make. */
  toPay: Owed[];
  /** Who owes the bank for tonight, after any cash-out. */
  owes: Owed[];
}

/** What came in and went out of the bank so far, and who still owes what. `paidOut` is the players whose payout is marked. */
export function bankNow(summary: Pick<PokerSummary, 'lines'>, paidOut: readonly string[] = [], tabs: Record<string, PlayerTab> = {}): Bank {
  const bank: Bank = { inCents: 0, outCents: 0, toPay: [], owes: [] };
  for (const line of summary.lines) {
    const owed = owedOn(line.buyIns);
    bank.inCents += total(line.buyIns) - owed;
    const { pay: due, stillOwes } = cashOutWithDebt(line.cashOut ?? 0, owed);
    // What went to past games stays in the bank.
    const pay = due - Math.min(tabs[line.player.id]?.taken ?? 0, due);
    if (paidOut.includes(line.player.id)) bank.outCents += pay;
    else if (pay > 0) bank.toPay.push({ line, cents: pay });
    if (stillOwes > 0) bank.owes.push({ line, cents: stillOwes });
  }
  return bank;
}

function total(buyIns: BuyIn[]): number {
  return buyIns.reduce((sum, b) => sum + b.amount_cents, 0);
}

/** How much more a player may owe the host: their limit, less past games and what they owe tonight. Can be below zero. */
export function creditLeft(line: PokerPlayerLine, tab: PlayerTab): number {
  return tab.limit - tab.past - cashOutWithDebt(line.cashOut ?? 0, owedOn(line.buyIns)).stillOwes;
}
