/** The time frames on the Stats tab: the last 7, 30 or 90 days, this year so far, all time, or days you pick. */
export type BankrollPeriod = '7d' | '30d' | '90d' | 'ytd' | 'all' | 'custom';

export const BANKROLL_PERIODS: readonly BankrollPeriod[] = ['7d', '30d', '90d', 'ytd', 'all', 'custom'];

/** Short labels for the chips. */
export const periodChip: Record<BankrollPeriod, string> = {
  '7d': '7D',
  '30d': '30D',
  '90d': '90D',
  ytd: 'YTD',
  all: 'All',
  custom: 'Custom',
};

/** Full labels for screen readers and graph subtitles. */
export const periodLabel: Record<BankrollPeriod, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  ytd: 'This year',
  all: 'All time',
  custom: 'Custom',
};

/** The default time frame. */
export const DEFAULT_PERIOD: BankrollPeriod = 'all';

export function isBankrollPeriod(p: string | undefined): p is BankrollPeriod {
  return !!p && (BANKROLL_PERIODS as readonly string[]).includes(p);
}

/** Midnight at the start of this day, local time. */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * The [from, to) range to ask the database for, as ISO strings. Day counts run back from now,
 * YTD from midnight on January 1, and All time has no start. A custom range covers whole days,
 * including all of the "to" day.
 */
export function bankrollRange(
  period: BankrollPeriod,
  now: Date,
  custom?: { from: Date; to: Date },
): { from?: string; to?: string } {
  if (period === 'all') return {};
  if (period === 'ytd') return { from: new Date(now.getFullYear(), 0, 1).toISOString() };
  if (period === 'custom') {
    const start = startOfDay(custom?.from ?? now);
    const end = startOfDay(custom?.to ?? now);
    end.setDate(end.getDate() + 1);
    return { from: start.toISOString(), to: end.toISOString() };
  }
  const from = new Date(now);
  from.setDate(from.getDate() - (period === '7d' ? 7 : period === '30d' ? 30 : 90));
  return { from: from.toISOString() };
}
