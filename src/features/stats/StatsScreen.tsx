import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { filterBySource, getMyTotals, type BankrollSource } from '../../api/stats';
import { useAsync } from '../../lib/useAsync';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { colors, space } from '../../ui/theme';
import { Body, Title } from '../../ui/Title';
import { BANKROLL_PERIODS, bankrollRange, DEFAULT_PERIOD, periodLabel, startOfDay, type BankrollPeriod } from './bankrollRange';
import { MyTotalsSection } from './MyTotalsSection';

const SOURCES: BankrollSource[] = ['all', 'groups', 'personal'];
const sourceLabel: Record<BankrollSource, string> = { all: 'All', groups: 'Groups', personal: 'Personal' };

/**
 * The Stats tab: your bankroll (overall up/down across your groups and personal logs) for a
 * time frame, with a Groups / Personal / All filter.
 * Graphs will live here in a later version.
 */
export function StatsScreen() {
  const [period, setPeriod] = useState<BankrollPeriod>(DEFAULT_PERIOD);
  const [source, setSource] = useState<BankrollSource>('all');
  const [customFrom, setCustomFrom] = useState(() => {
    const d = startOfDay(new Date());
    d.setMonth(d.getMonth() - 1);
    return d;
  });
  const [customTo, setCustomTo] = useState(() => startOfDay(new Date()));
  const range = bankrollRange(period, new Date(), { from: customFrom, to: customTo });
  // Re-query when the period or the custom days change (not on every render's new "now").
  const key = period === 'custom' ? `${customFrom.toISOString()}|${customTo.toISOString()}` : period;
  const totals = useAsync(() => getMyTotals(range), [key]);

  useFocusEffect(
    useCallback(() => {
      void totals.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  return (
    <Screen scroll>
      <Title>Bankroll</Title>
      <Chips<BankrollPeriod> label="Time frame" options={BANKROLL_PERIODS} value={period} onChange={setPeriod} format={(p) => periodLabel[p]} />
      {period === 'custom' ? (
        <View style={styles.dates}>
          <View style={styles.date}>
            <Text style={styles.dateLabel}>From</Text>
            <DateTimePicker
              value={customFrom}
              mode="date"
              display="compact"
              maximumDate={customTo}
              onChange={(_e, d) => d && setCustomFrom(startOfDay(d))}
              accessibilityLabel="From date"
            />
          </View>
          <View style={styles.date}>
            <Text style={styles.dateLabel}>To</Text>
            <DateTimePicker
              value={customTo}
              mode="date"
              display="compact"
              minimumDate={customFrom}
              maximumDate={new Date()}
              onChange={(_e, d) => d && setCustomTo(startOfDay(d))}
              accessibilityLabel="To date"
            />
          </View>
        </View>
      ) : null}
      <Chips<BankrollSource> label="Show" options={SOURCES} value={source} onChange={setSource} format={(s) => sourceLabel[s]} />
      <MyTotalsSection state={{ ...totals, data: totals.data ? filterBySource(totals.data, source) : totals.data }} />
      {totals.data && filterBySource(totals.data, source).length === 0 ? <Body muted>No finished sessions in this time frame.</Body> : null}
      <Body muted>Graphs of your bankroll over time are coming in a later version.</Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  dates: { flexDirection: 'row', gap: space.md },
  date: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dateLabel: { color: colors.muted, fontSize: 15 },
});
