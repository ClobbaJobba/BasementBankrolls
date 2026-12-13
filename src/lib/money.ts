/**
 * Money helpers. All money in the app is whole cents (an integer), never a decimal,
 * so adding $0.10 and $0.20 gives exactly 30 cents.
 */

export type ParseMoneyError = 'empty' | 'invalid' | 'negative' | 'too_precise';
export type ParseMoneyResult = { ok: true; cents: number } | { ok: false; error: ParseMoneyError };

// Optional currency symbol, then either digits with correctly placed thousands commas or
// plain digits, then an optional decimal part.
const AMOUNT = /^[$€£]?((?:\d{1,3}(?:,\d{3})+)|\d*)(?:\.(\d*))?$/;

/** Turns what someone typed ("$1,000.50", "20", ".25") into cents, or explains what's wrong. */
export function parseMoney(input: string): ParseMoneyResult {
  let text = input.trim();
  if (text === '') return { ok: false, error: 'empty' };

  let negative = false;
  if (text.startsWith('-')) {
    negative = true;
    text = text.slice(1).trim();
  }

  const match = AMOUNT.exec(text);
  if (!match) return { ok: false, error: 'invalid' };
  const whole = match[1].replace(/,/g, '');
  const fraction = match[2] ?? '';
  if (whole === '' && fraction === '') return { ok: false, error: 'invalid' };
  if (negative) return { ok: false, error: 'negative' };
  if (fraction.length > 2) return { ok: false, error: 'too_precise' };

  // Build cents from the digits as text, so floating-point rounding can't creep in.
  const cents = Number(whole || '0') * 100 + Number(fraction.padEnd(2, '0') || '0');
  if (!Number.isSafeInteger(cents)) return { ok: false, error: 'invalid' };
  return { ok: true, cents };
}

/** Shows cents as money in the given currency, e.g. formatMoney(3000, 'USD', { sign: true }) is "+$30.00". */
export function formatMoney(cents: number, currency: string, opts: { sign?: boolean } = {}): string {
  // The sign is added by hand: the phone's JavaScript engine can ignore Intl's signDisplay.
  const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Math.abs(cents) / 100);
  if (cents < 0) return `-${amount}`;
  return opts.sign && cents > 0 ? `+${amount}` : amount;
}

/** Green for a win, red for a loss, nothing for even. */
export function moneyTone(cents: number): 'win' | 'loss' | undefined {
  return cents > 0 ? 'win' : cents < 0 ? 'loss' : undefined;
}

/** Shows blinds as stakes, e.g. formatStakes(10, 20, 'USD') is "$0.10/$0.20". */
export function formatStakes(smallBlindCents: number, bigBlindCents: number, currency: string): string {
  return `${formatMoney(smallBlindCents, currency)}/${formatMoney(bigBlindCents, currency)}`;
}
