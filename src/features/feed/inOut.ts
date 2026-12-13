import { formatMoney } from '../../lib/money';

/** A poker player's buy-in and cash-out as one short line, e.g. "In $20.00 · out $35.00". */
export function inOutText(details: Record<string, Record<string, number | null>>, currency: string): string | null {
  const poker = details.poker_cash;
  if (!poker) return null;
  const out = poker.cashOutCents === null || poker.cashOutCents === undefined ? '–' : formatMoney(poker.cashOutCents, currency);
  return `In ${formatMoney(poker.buyInCents ?? 0, currency)} · out ${out}`;
}
