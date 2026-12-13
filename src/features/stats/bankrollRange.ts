/** The time frames on the Stats tab. */
export type BankrollPeriod = 'week' | 'month' | 'year' | 'custom';

export const BANKROLL_PERIODS: readonly BankrollPeriod[] = ['week', 'month', 'year', 'custom'];

export const periodLabel: Record<BankrollPeriod, string> = {
  week: 'Past week',
  month: 'Past month',
  year: 'Past year',
  custom: 'Custom',
};

/** The default time frame. */
export const DEFAULT_PERIOD: BankrollPeriod = 'year';

/** Midnight at the start of this day, local time. */
export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * The [from, to) range to ask the database for, as ISO strings. Preset periods run up to now;
 * a custom range covers whole days, including all of the "to" day.
 */
export function bankrollRange(
  period: BankrollPeriod,
  now: Date,
  custom?: { from: Date; to: Date },
): { from: string; to?: string } {
  const from = new Date(now);
  if (period === 'week') from.setDate(from.getDate() - 7);
  else if (period === 'month') from.setMonth(from.getMonth() - 1);
  else if (period === 'year') from.setFullYear(from.getFullYear() - 1);
  else {
    const start = startOfDay(custom?.from ?? now);
    const end = startOfDay(custom?.to ?? now);
    end.setDate(end.getDate() + 1);
    return { from: start.toISOString(), to: end.toISOString() };
  }
  return { from: from.toISOString() };
}
