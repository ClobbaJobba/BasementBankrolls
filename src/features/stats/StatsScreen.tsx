import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActionSheetIOS, Alert, StyleSheet, Text, View } from 'react-native';

import { listMyGroups } from '../../api/groups';
import { listFriends } from '../../api/people';
import { filterBySource, getBankrollSeries, getGroupBankrollSeries, getMyTotals, type BankrollSource } from '../../api/stats';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { colors, space } from '../../ui/theme';
import { Body, Title } from '../../ui/Title';
import { BankrollGraphCard } from './BankrollGraphCard';
import {
  buildLines,
  currenciesIn,
  filterRows,
  friendPeople,
  graphDomain,
  groupPeople,
  ME,
  shortDate,
  toggleFriend,
  type ComparedFriend,
} from './bankrollGraph';
import { BANKROLL_PERIODS, bankrollRange, DEFAULT_PERIOD, periodLabel, startOfDay, type BankrollPeriod } from './bankrollRange';
import { FriendPicker } from './FriendPicker';
import { MyTotalsSection } from './MyTotalsSection';
import { PeopleToggles } from './PeopleToggles';

const SOURCES: BankrollSource[] = ['all', 'groups', 'personal'];

/**
 * The Stats tab: your bankroll for a time frame, as totals and a graph over time.
 * - All: everything you played (groups and personal logs), compared with up to 4 friends you pick.
 * - Groups: pick one of your groups from a menu; everyone who played in it is on the graph,
 *   and you can tap people to hide them.
 * - Personal: your personal logs only, just your own line.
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
  const [group, setGroup] = useState<{ id: string; name: string } | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [compared, setCompared] = useState<ComparedFriend[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [currencyPick, setCurrencyPick] = useState<string | null>(null);
  const friends = useAsync(listFriends, []);
  const groups = useAsync(listMyGroups, []);
  const friendIds = source === 'all' ? compared.map((f) => f.id) : [];
  const groupId = source === 'groups' ? (group?.id ?? null) : null;
  const series = useAsync(
    () => (groupId ? getGroupBankrollSeries(groupId, range) : getBankrollSeries(friendIds, range)),
    [key, groupId, friendIds.join(',')],
  );

  useFocusEffect(
    useCallback(() => {
      void totals.reload();
      void series.reload();
      void friends.reload();
      void groups.reload();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  // Groups opens a menu of your groups; All asks which friends to compare with the first time.
  const pickGroup = () => {
    const list = groups.data ?? [];
    if (list.length === 0) {
      Alert.alert('No groups yet', 'Join or create a group on the Groups tab to see its graph.');
      return;
    }
    const choose = (g: { id: string; name: string }) => {
      if (g.id !== group?.id) setHidden(new Set());
      setGroup({ id: g.id, name: g.name });
      setSource('groups');
    };
    ActionSheetIOS.showActionSheetWithOptions(
      { title: 'Show a group', options: [...list.map((g) => g.name), 'Cancel'], cancelButtonIndex: list.length },
      (i) => {
        if (i < list.length) choose(list[i]);
      },
    );
  };
  const onSource = (s: BankrollSource) => {
    if (s === 'groups') return pickGroup();
    setSource(s);
    if (s === 'all' && compared.length === 0 && (friends.data?.length ?? 0) > 0) setPickerOpen(true);
  };
  const sourceText = (s: BankrollSource) =>
    s === 'all' ? 'All' : s === 'personal' ? 'Personal' : source === 'groups' && group ? `${group.name} ▾` : 'Groups ▾';

  // The graph: rows for the filter, one currency at a time, from the start of the time frame to now.
  const waitingForGroup = source === 'groups' && !group;
  const rows = waitingForGroup ? [] : filterRows(series.data ?? [], { source: source === 'groups' ? 'all' : source });
  const currencies = currenciesIn(rows);
  const currency = currencyPick && currencies.includes(currencyPick) ? currencyPick : currencies[0];
  const { start, end } = graphDomain(range);
  const others = source === 'groups' ? groupPeople(rows) : source === 'all' ? friendPeople(compared) : [];
  const people = [ME, ...others.filter((p) => !hidden.has(p.key))];
  const lines = currency ? buildLines(rows, people, currency, { start, end }) : [];
  const filterText = source === 'groups' ? (group?.name ?? 'Groups') : source === 'all' ? 'All' : 'Personal';
  const periodText =
    period === 'custom' ? `${shortDate(start, true)} – ${shortDate(end - 1, true)}` : `${periodLabel[period]} (since ${shortDate(start, true)})`;
  const myTotals = totals.data ? filterBySource(totals.data, source) : totals.data;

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
      <Chips<BankrollSource> label="Show" options={SOURCES} value={source} onChange={onSource} format={sourceText} />

      {source === 'all' ? (
        <View style={styles.compare}>
          <Text style={styles.compareText} numberOfLines={2}>
            {compared.length === 0 ? 'Just you. Add friends to compare.' : `With ${compared.map((f) => f.name).join(', ')}`}
          </Text>
          <Button
            title={compared.length === 0 ? 'Compare with friends' : 'Change friends'}
            variant="secondary"
            onPress={() => setPickerOpen(true)}
          />
        </View>
      ) : null}
      {source === 'groups' && group ? (
        <PeopleToggles
          people={others}
          hidden={hidden}
          onToggle={(k) =>
            setHidden((h) => {
              const next = new Set(h);
              if (next.has(k)) next.delete(k);
              else next.add(k);
              return next;
            })
          }
          onShowAll={() => setHidden(new Set())}
        />
      ) : null}

      {source !== 'groups' ? <MyTotalsSection state={{ ...totals, data: myTotals }} /> : null}
      {!waitingForGroup && series.data && rows.length === 0 ? <Body muted>No finished sessions in this time frame.</Body> : null}
      {series.error ? <Body muted>Couldn’t load the graph. Switch tabs and come back to try again.</Body> : null}
      {currencies.length > 1 ? <Chips<string> label="Currency" options={currencies} value={currency ?? ''} onChange={setCurrencyPick} /> : null}
      {currency ? <BankrollGraphCard lines={lines} currency={currency} start={start} end={end} subtitle={`${periodText} · ${filterText}`} /> : null}

      <FriendPicker
        visible={pickerOpen}
        friends={friends.data ?? []}
        selected={compared}
        onToggle={(f) => setCompared((current) => toggleFriend(current, f))}
        onClose={() => setPickerOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  dates: { flexDirection: 'row', gap: space.md },
  date: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  dateLabel: { color: colors.muted, fontSize: 15 },
  compare: { gap: space.sm },
  compareText: { color: colors.text, fontSize: 15 },
});
