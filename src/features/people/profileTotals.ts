import type { ProfileTotalRow } from '../../api/people';
import type { CurrencyTotal } from '../stats/leaderboard';

/** Adds someone's totals up per currency (money in different currencies is never mixed). */
export function profileTotalsByCurrency(rows: ProfileTotalRow[]): CurrencyTotal[] {
  const map = new Map<string, CurrencyTotal>();
  for (const r of rows) {
    const t = map.get(r.currency) ?? { currency: r.currency, byGame: {} };
    t.byGame[r.game_kind] = (t.byGame[r.game_kind] ?? 0) + r.result_cents;
    map.set(r.currency, t);
  }
  return [...map.values()];
}
