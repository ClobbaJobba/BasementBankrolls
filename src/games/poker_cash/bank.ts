import type { BuyIn } from '../../api/types';
import type { PlayerTab } from './data';
import type { PokerPlayerLine, PokerSummary } from './summary';

/** How a buy-in was paid: into the cash box, by a payment app, or not yet. */
export type PaidBy = 'cash' | 'app' | 'owed';
export const PAID_BY: readonly PaidBy[] = ['cash', 'app', 'owed'];

export function paidByLabel(p: PaidBy): string {
  return p === 'cash' ? 'Cash' : p === 'app' ? 'Payment app' : 'Credit';
}

/** How this buy-in was paid, or null if it isn't marked (or isn't yours to see). */
export function paidByOf(b: BuyIn): PaidBy | null {
  return PAID_BY.find((p) => p === b.payment?.paid_by) ?? null;
}

/** The apps a buy-in can be paid through from ours. */
export type PaidVia = 'venmo' | 'zelle';

/**
 * Said to be paid by app, but the bank hasn't seen the money arrive. It counts like any other
 * buy-in; only the bank can confirm it, and the session can't end until they do.
 */
export function isUnconfirmed(b: BuyIn): boolean {
  return !b.approved && paidByOf(b) === 'app';
}

/** Which app a buy-in went through: "Venmo", "Zelle", or "Payment app" when we don't know. */
export function viaLabel(b: BuyIn): string {
  return b.payment?.via === 'venmo' ? 'Venmo' : b.payment?.via === 'zelle' ? 'Zelle' : paidByLabel('app');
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

/** What came in and went out one way. */
export interface PaymentFlow {
  by: PaidBy;
  /** Buy-ins paid this way. */
  inCents: number;
  /** Cash-outs paid this way. For owed, what was settled by taking it off a cash-out. */
  outCents: number;
}

export interface Bank {
  /**
   * Every way of paying, in the usual order. A buy-in nobody marked counts as the first way the
   * session takes money. A payout nobody marked counts as the way with the most money left.
   */
  flows: Record<PaidBy, PaymentFlow>;
  /** The buy-ins nobody marked. */
  unmarkedIn: number;
  /** The payouts nobody marked. */
  unmarkedOut: number;
  /** Taken off tonight's payouts for debts from past games. */
  olderDebts: number;
  /** Who still owes, after any cash-out. */
  owes: { line: PokerPlayerLine; cents: number }[];
}

/** The ways money changes hands, so everything but credit. */
export type MoneyWay = Exclude<PaidBy, 'owed'>;
/** What's left of what came in, each way. */
export type Available = Record<MoneyWay, number>;

/** The way with the most money left. The first one wins a tie. */
export function richestWay(available: Available, payable: readonly MoneyWay[]): MoneyWay {
  return payable.reduce((best, w) => (available[w] > available[best] ? w : best), payable[0]);
}

/** What came in and went out each way so far. `payable` is the ways this session takes and pays money. */
export function bankNow(
  summary: Pick<PokerSummary, 'lines'>,
  appPayouts: Record<string, number> = {},
  tabs: Record<string, PlayerTab> = {},
  payable: readonly MoneyWay[] = ['cash', 'app'],
): Bank {
  const buyIns = summary.lines.flatMap((l) => l.buyIns);
  const paidIn = (by: PaidBy | null) => total(buyIns.filter((b) => paidByOf(b) === by));
  const unmarkedIn = paidIn(null);
  const flows: Bank['flows'] = {
    cash: { by: 'cash', inCents: paidIn('cash'), outCents: 0 },
    app: { by: 'app', inCents: paidIn('app'), outCents: 0 },
    owed: { by: 'owed', inCents: paidIn('owed'), outCents: 0 },
  };
  flows[payable[0]].inCents += unmarkedIn;
  const unmarked: number[] = [];
  let olderDebts = 0;
  const owes: Bank['owes'] = [];
  for (const line of summary.lines) {
    const owed = owedOn(line.buyIns);
    const { pay: due, stillOwes } = cashOutWithDebt(line.cashOut ?? 0, owed);
    // What went to past games stays in the box.
    const taken = Math.min(tabs[line.player.id]?.taken ?? 0, due);
    const pay = due - taken;
    olderDebts += taken;
    flows.owed.outCents += owed - stillOwes;
    if (appPayouts[line.player.id] === undefined) unmarked.push(pay);
    else {
      // The cash-out may have been corrected since, so never more by app than there is to pay.
      const byApp = Math.min(appPayouts[line.player.id], pay);
      flows.app.outCents += byApp;
      flows.cash.outCents += pay - byApp;
    }
    if (stillOwes > 0) owes.push({ line, cents: stillOwes });
  }
  // After the marked ones, so each goes where the money really is.
  for (const pay of unmarked) flows[richestWay(leftIn(flows), payable)].outCents += pay;
  return {
    flows,
    unmarkedIn,
    unmarkedOut: unmarked.reduce((sum, pay) => sum + pay, 0),
    olderDebts,
    owes,
  };
}

function leftIn(flows: Bank['flows']): Available {
  return { cash: flows.cash.inCents - flows.cash.outCents, app: flows.app.inCents - flows.app.outCents };
}

/** What's left each way, before paying out these players: their payouts are left out if they're in already. */
export function availableNow(
  summary: Pick<PokerSummary, 'lines'>,
  exceptIds: readonly string[],
  appPayouts: Record<string, number>,
  tabs: Record<string, PlayerTab>,
  payable: readonly MoneyWay[],
): Available {
  const lines = summary.lines.map((l) => (exceptIds.includes(l.player.id) ? { ...l, cashOut: null } : l));
  return leftIn(bankNow({ lines }, appPayouts, tabs, payable).flows);
}

function total(buyIns: BuyIn[]): number {
  return buyIns.reduce((sum, b) => sum + b.amount_cents, 0);
}

/** How much more a player may owe the host: their limit, less past games and what they owe tonight. Can be below zero. */
export function creditLeft(line: PokerPlayerLine, tab: PlayerTab): number {
  return tab.limit - tab.past - cashOutWithDebt(line.cashOut ?? 0, owedOn(line.buyIns)).stillOwes;
}
