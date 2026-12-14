import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { listFriends } from '../../api/people';
import { filterBySource, getBankrollSeries, getMyTotals, type BankrollSource } from '../../api/stats';
import { useAsync } from '../../lib/useAsync';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { colors, space } from '../../ui/theme';
import { Body, Title } from '../../ui/Title';
import { BANKROLL_PERIODS, bankrollRange, DEFAULT_PERIOD, periodLabel, startOfDay, type BankrollPeriod } from './bankrollRange';
import { BankrollGraphCard } from './BankrollGraphCard';
import { buildLines, currenciesIn, filterRows, graphDomain, myGroups, shortDate, toggleFriend, type ComparedFriend } from './bankrollGraph';
import { CompareFriends } from './CompareFriends';
import { MyTotalsSection } from './MyTotalsSection';

const SOURCES: BankrollSource[] = ['all', 'groups', 'personal'];
const sourceLabel: Record<BankrollSource, string> = { all: 'All', groups: 'Groups', personal: 'Personal' };

const ALL_GROUPS = 'all';

/**
 * The Stats tab: your bankroll (overall up/down across your groups and personal logs) for a
 * time frame, with an All / Groups / Personal filter (and one group, under Groups), a graph
 * of it over time, and up to 4 friends on the same graph to compare.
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
  const [groupId, setGroupId] = useState<string>(ALL_GROUPS);
  const [compared, setCompared] = useState<ComparedFriend[]>([]);
  const [currencyPick, setCurrencyPick] = useState<string | null>(null);
  const friends = useAsync(listFriends, []);
  const friendIds = compared.map((f) => f.id);
  const series = useAsync(() => getBankrollSeries(friendIds, range), [key, friendIds.join(',')]);

  useFocusEffect(
    useCallback(() => {
      void totals.reload();
      void series.reload();
      void friends.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  // The graph: rows for the filter, one currency at a time, from the start of the time frame to now.
  const rows = series.data ?? [];
  const groups = myGroups(rows);
  const pickedGroup = source === 'groups' && groups.some((g) => g.id === groupId) ? groupId : ALL_GROUPS;
  const shown = filterRows(rows, { source, groupId: pickedGroup === ALL_GROUPS ? null : pickedGroup });
  const currencies = currenciesIn(shown);
  const currency = currencyPick && currencies.includes(currencyPick) ? currencyPick : currencies[0];
  const { start, end } = graphDomain(range);
  const lines = currency ? buildLines(shown, { me: { id: 'me', name: 'You' }, friends: compared }, currency, { start, end }) : [];
  const filterText =
    source === 'groups' && pickedGroup !== ALL_GROUPS ? (groups.find((g) => g.id === pickedGroup)?.name ?? 'Groups') : sourceLabel[source];
  const periodText =
    period === 'custom' ? `${shortDate(start, true)} – ${shortDate(end - 1, true)}` : `${periodLabel[period]} (since ${shortDate(start, true)})`;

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
      {source === 'groups' && groups.length > 1 ? (
        <Chips<string>
          label="Group"
          options={[ALL_GROUPS, ...groups.map((g) => g.id)]}
          value={pickedGroup}
          onChange={setGroupId}
          format={(id) => (id === ALL_GROUPS ? 'All groups' : (groups.find((g) => g.id === id)?.name ?? ''))}
        />
      ) : null}
      {source === 'groups' && pickedGroup !== ALL_GROUPS ? null : (
        <MyTotalsSection state={{ ...totals, data: totals.data ? filterBySource(totals.data, source) : totals.data }} />
      )}
      {totals.data && filterBySource(totals.data, source).length === 0 ? <Body muted>No finished sessions in this time frame.</Body> : null}
      <CompareFriends
        friends={friends.data ?? []}
        selected={compared}
        onToggle={(f) => setCompared((current) => toggleFriend(current, f))}
      />
      {currencies.length > 1 ? (
        <Chips<string> label="Currency" options={currencies} value={currency ?? ''} onChange={setCurrencyPick} />
      ) : null}
      {series.error ? <Body muted>Couldn’t load the graph. Pull down or switch tabs to try again.</Body> : null}
      {currency ? <BankrollGraphCard lines={lines} currency={currency} start={start} end={end} subtitle={`${periodText} · ${filterText}`} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  dates: { flexDirection: 'row', gap: space.md },
  date: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dateLabel: { color: colors.muted, fontSize: 15 },
});
