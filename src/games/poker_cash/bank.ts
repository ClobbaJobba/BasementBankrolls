import type { BuyIn } from '../../api/types';
import type { PokerPlayerLine, PokerSummary } from './summary';

/** How a buy-in was paid: into the cash box, by a payment app, or not yet. */
export type PaidBy = 'cash' | 'app' | 'owed';
export const PAID_BY: readonly PaidBy[] = ['cash', 'app', 'owed'];

export function paidByLabel(p: PaidBy): string {
  return p === 'cash' ? 'Cash' : p === 'app' ? 'Payment app' : 'Owes it';
}

/** How this buy-in was paid, or null if it isn't marked (or isn't yours to see). */
export function paidByOf(b: BuyIn): PaidBy | null {
  return PAID_BY.find((p) => p === b.payment?.paid_by) ?? null;
}

/** How this player's latest marked buy-in was paid: offered first for their next one. */
export function lastPaidBy(buyIns: BuyIn[]): PaidBy | null {
  return [...buyIns].reverse().map(paidByOf).find((p) => p !== null) ?? null;
}

/** What a player still owes the bank for buy-ins, before any cash-out. */
export function owedOn(buyIns: BuyIn[]): number {
  return total(buyIns.filter((b) => paidByOf(b) === 'owed'));
}

/** Squares a cash-out with what's owed: the bank pays out the rest, or some is still owed. */
export function cashOutWithDebt(cashOut: number, owed: number): { pay: number; stillOwes: number } {
  return { pay: Math.max(0, cashOut - owed), stillOwes: Math.max(0, owed - cashOut) };
}

export interface Bank {
  /** Buy-ins paid in cash. Ones nobody marked count here, since cash is what a home game assumes. */
  cashIn: number;
  /** The part of cashIn that nobody marked. */
  unmarked: number;
  /** Buy-ins paid by app: not in the box. */
  appIn: number;
  /** What players who cashed out were paid, after what they owed came off. */
  paidOut: number;
  /** Starting cash, plus cash in, minus paid out. Null until the starting cash is set. */
  inBox: number | null;
  /** Who still owes, after any cash-out. */
  owes: { line: PokerPlayerLine; cents: number }[];
}

/** What should be in the cash box right now. Cash-outs are taken as paid from the box. */
export function bankNow(summary: PokerSummary, floatCents: number | null): Bank {
  const buyIns = summary.lines.flatMap((l) => l.buyIns);
  const unmarked = total(buyIns.filter((b) => paidByOf(b) === null));
  const cashIn = total(buyIns.filter((b) => paidByOf(b) === 'cash')) + unmarked;
  let paidOut = 0;
  const owes: Bank['owes'] = [];
  for (const line of summary.lines) {
    const { pay, stillOwes } = cashOutWithDebt(line.cashOut ?? 0, owedOn(line.buyIns));
    paidOut += pay;
    if (stillOwes > 0) owes.push({ line, cents: stillOwes });
  }
  return {
    cashIn,
    unmarked,
    appIn: total(buyIns.filter((b) => paidByOf(b) === 'app')),
    paidOut,
    inBox: floatCents === null ? null : floatCents + cashIn - paidOut,
    owes,
  };
}

function total(buyIns: BuyIn[]): number {
  return buyIns.reduce((sum, b) => sum + b.amount_cents, 0);
}
