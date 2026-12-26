import { parseMoney } from '../../lib/money';
import { cashOutWithDebt, owedOn, richestWay, type Available, type MoneyWay } from './bank';
import type { PokerPlayerLine, PokerSummary } from './summary';

/** A cash-out the host has approved: it's this player's final chips, with nothing left to enter. */
export function isSettled(line: PokerPlayerLine): boolean {
  return line.cashOut !== null && line.approved;
}

/** Everyone's cash-out is approved, no buy-in is waiting and it all adds up, so there's nothing to count. */
export function readyToEnd(summary: PokerSummary): boolean {
  return summary.difference === 0 && summary.lines.every((l) => isSettled(l) && l.buyIns.every((b) => b.approved));
}

export interface CloseTally {
  /** Final chips by player id, for everyone whose box is filled in. */
  counted: Record<string, number>;
  /** Players whose box has something in it that isn't an amount. */
  invalid: string[];
  /** How many boxes are still empty. */
  missing: number;
  /** Everything counted so far, minus the pot. 0 with nothing missing means it adds up. */
  difference: number;
}

/** Adds up the final chips typed so far (`typed`: player id to text; an empty box isn't counted yet). */
export function closeTally(lines: PokerPlayerLine[], typed: Record<string, string>): CloseTally {
  const counted: Record<string, number> = {};
  const invalid: string[] = [];
  let missing = 0;
  let sum = 0;
  for (const { player } of lines) {
    const text = (typed[player.id] ?? '').trim();
    if (!text) {
      missing += 1;
      continue;
    }
    const r = parseMoney(text);
    if (r.ok) {
      counted[player.id] = r.cents;
      sum += r.cents;
    } else {
      invalid.push(player.id);
    }
  }
  return { counted, invalid, missing, difference: sum - lines.reduce((s, l) => s + l.buyInTotal, 0) };
}

/** The line at the bottom of Final chips, which changes as you type. */
export function tallyLine(t: CloseTally, money: (cents: number) => string): string {
  if (t.invalid.length > 0) return "One of these doesn't look like an amount.";
  if (t.missing > 0) {
    const who = `${t.missing} ${t.missing === 1 ? 'player' : 'players'} to go`;
    return t.difference > 0 ? `${money(t.difference)} more than the buy-ins already · ${who}` : `${money(-t.difference)} still to count · ${who}`;
  }
  if (t.difference === 0) return 'It adds up.';
  return `${money(Math.abs(t.difference))} ${t.difference > 0 ? 'more' : 'less'} than the buy-ins`;
}

/**
 * What saving has to do: cash-outs that are new or different, and ones already right that
 * only need approving. Untouched ones are left alone, so their counted chips stay.
 */
export function closeChanges(
  lines: PokerPlayerLine[],
  counted: Record<string, number>,
  canApprove: (line: PokerPlayerLine) => boolean,
): { set: { playerId: string; cents: number }[]; approve: string[] } {
  const set: { playerId: string; cents: number }[] = [];
  const approve: string[] = [];
  for (const line of lines) {
    const cents = counted[line.player.id];
    if (cents === undefined) continue;
    if (cents !== line.cashOut) set.push({ playerId: line.player.id, cents });
    else if (!line.approved && canApprove(line)) approve.push(line.player.id);
  }
  return { set, approve };
}

/** What Final chips needs to know about paying people out. */
export interface PayoutOptions {
  /** The ways this session pays. */
  payable: readonly MoneyWay[];
  /** What's marked so far: the part of each payout that went by app. */
  marked: Record<string, number>;
  /** Whose payout you can't mark. */
  skipId?: string | null;
  /** What's left each way before paying out these players. */
  available(exceptIds: readonly string[]): Available;
}

/**
 * How each payout goes, in the order they're listed: the way you picked, else whichever has the
 * most money left once the ones above it are paid.
 */
export function payoutWays(lines: PokerPlayerLine[], counted: Record<string, number>, how: Record<string, MoneyWay>, { payable, available }: PayoutOptions): Record<string, MoneyWay> {
  const left = { ...available(lines.map((l) => l.player.id)) };
  const ways: Record<string, MoneyWay> = {};
  for (const l of lines) {
    const { id } = l.player;
    if (counted[id] === undefined) continue;
    ways[id] = how[id] ?? richestWay(left, payable);
    left[ways[id]] -= cashOutWithDebt(counted[id], owedOn(l.buyIns)).pay;
  }
  return ways;
}

/**
 * How much of each payout goes by app, for the ones to mark on saving. One you didn't pick
 * goes the way with the most money left; one already marked, for the same amount, is left as it is.
 */
export function closePayouts(
  lines: PokerPlayerLine[],
  counted: Record<string, number>,
  how: Record<string, MoneyWay>,
  options: PayoutOptions,
): Record<string, number> {
  const { marked, skipId } = options;
  const ways = payoutWays(lines, counted, how, options);
  const byApp: Record<string, number> = {};
  for (const l of lines) {
    const { id } = l.player;
    const cents = counted[id];
    if (cents === undefined || id === skipId) continue;
    const { pay } = cashOutWithDebt(cents, owedOn(l.buyIns));
    if (pay === 0 || (!how[id] && marked[id] !== undefined && cents === l.cashOut)) continue;
    byApp[id] = ways[id] === 'app' ? pay : 0;
  }
  return byApp;
}
