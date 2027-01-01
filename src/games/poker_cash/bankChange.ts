import type { BankChange } from './data';
import { cashOutWithDebt, owedOn, paidByOf } from './bank';
import type { PokerSummary } from './summary';

/** Where the money the bank holds came from and went, for handing it to somebody else. */
export interface Holding {
  /** Buy-ins that were paid, so not the ones on credit. */
  inCents: number;
  /** Payouts, one per player, once what they owed came off. */
  paid: { playerId: string; name: string; cents: number }[];
  /** What the next bank needs. Never below zero. */
  cents: number;
}

/**
 * What the bank is holding for the game: buy-ins paid, less every payout. What was taken off
 * a payout for an older debt stays with them, since that was owed to them.
 */
export function bankHolding(summary: PokerSummary): Holding {
  const inCents = summary.lines.flatMap((l) => l.buyIns).reduce((sum, b) => sum + (paidByOf(b) === 'owed' ? 0 : b.amount_cents), 0);
  const paid = summary.lines.flatMap((l) => {
    if (l.cashOut === null) return [];
    const cents = cashOutWithDebt(l.cashOut, owedOn(l.buyIns)).pay;
    return cents > 0 ? [{ playerId: l.player.id, name: l.player.display_name, cents }] : [];
  });
  return { inCents, paid, cents: Math.max(inCents - paid.reduce((sum, p) => sum + p.cents, 0), 0) };
}

/** Whether a change is still waiting for the new bank's answer. */
export function isWaiting(c: BankChange | null): c is BankChange {
  return c?.status === 'sent' || c?.status === 'not_arrived';
}
