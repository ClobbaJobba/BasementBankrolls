import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';

import { useAsync } from '../../lib/useAsync';
import { Screen } from '../../ui/Screen';
import { Body } from '../../ui/Title';
import { loadMyTotals, MyTotalsSection } from './MyTotalsSection';

/**
 * The Stats tab: your overall up/down across every group. Graphs will live here in a
 * later version.
 */
export function StatsScreen() {
  const totals = useAsync(loadMyTotals, []);

  useFocusEffect(
    useCallback(() => {
      void totals.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  return (
    <Screen scroll>
      <MyTotalsSection state={totals} />
      <Body muted>Graphs of your bankroll over time are coming in a later version.</Body>
    </Screen>
  );
}
