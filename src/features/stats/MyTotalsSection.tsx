import { getMyTotals } from '../../api/stats';
import { formatMoney } from '../../lib/money';
import { pickResult } from '../../lib/results';
import { Card, Row, SectionTitle } from '../../ui/Card';
import type { AsyncState } from '../../lib/useAsync';
import type { MyTotalsDbRow } from '../../api/stats';
import { totalsByCurrency } from './leaderboard';
import { viewLabel } from './viewLabel';

export const loadMyTotals = getMyTotals;

/** Your overall up/down on Home: one line per currency, with each game underneath. */
export function MyTotalsSection({ state }: { state: AsyncState<MyTotalsDbRow[]> }) {
  const totals = totalsByCurrency(state.data ?? []);
  if (totals.length === 0) return null;
  return (
    <>
      <SectionTitle>Your up/down</SectionTitle>
      <Card>
        {totals.map((t) => (
          <Row
            key={t.currency}
            left={formatMoney(pickResult(t.byGame, 'combined'), t.currency, { sign: true })}
            sub={Object.entries(t.byGame)
              .map(([kind, cents]) => `${viewLabel(kind)} ${formatMoney(cents, t.currency, { sign: true })}`)
              .join(' · ')}
            right={t.currency}
          />
        ))}
      </Card>
    </>
  );
}
