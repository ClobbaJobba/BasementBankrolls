import DateTimePicker from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { SymbolView } from 'expo-symbols';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { FeedFilters } from '../../api/feed';
import { listMyGroups } from '../../api/groups';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { IconButton } from '../../ui/IconButton';
import { Screen } from '../../ui/Screen';
import { colors, radius, space } from '../../ui/theme';
import { FeedList } from '../feed/FeedList';
import { LogFilterBar } from '../filters/LogFilterBar';
import { NO_FILTERS, toFeedFilters, type LogFilters } from '../filters/logFilters';
import { startOfDay } from '../stats/bankrollRange';

/** What the search bar adds to the filters: key words, and optionally a date range (whole days). */
export function searchFilters(search: { query: string; byDate: boolean; from: Date; to: Date }): FeedFilters {
  const end = startOfDay(search.to);
  end.setDate(end.getDate() + 1);
  return {
    ...(search.query.trim() ? { query: search.query.trim() } : {}),
    ...(search.byDate ? { from: startOfDay(search.from).toISOString(), to: end.toISOString() } : {}),
  };
}

/**
 * The Logs tab. New entry is the gold + in the top bar. Pinned at the top: a search box (key
 * words in the name or note; the calendar adds a date range) and the Game types and Logs
 * menus. Under it, your logs, newest made first, under a heading per month with its net.
 */
export function LogsScreen() {
  const { profile } = useAuth();
  const groups = useAsync(listMyGroups, []);
  const [filters, setFilters] = useState<LogFilters>(NO_FILTERS);
  const [typed, setTyped] = useState('');
  const [query, setQuery] = useState('');
  const [byDate, setByDate] = useState(false);
  const [from, setFrom] = useState(() => {
    const d = startOfDay(new Date());
    d.setMonth(d.getMonth() - 1);
    return d;
  });
  const [to, setTo] = useState(() => startOfDay(new Date()));

  // Search once typing pauses, not on every letter.
  useEffect(() => {
    const t = setTimeout(() => setQuery(typed), 400);
    return () => clearTimeout(t);
  }, [typed]);

  const search = searchFilters({ query, byDate, from, to });
  const narrowed = Object.keys(search).length > 0 || filters.gameKinds.length > 0 || filters.sources.length > 0;

  const header = (
    <>
      <View style={styles.search}>
        <SymbolView name="magnifyingglass" size={18} tintColor={colors.accent} fallback={<Text style={styles.glyph}>⌕</Text>} />
        <TextInput
          accessibilityLabel="Search your logs"
          placeholder="Search your logs"
          placeholderTextColor={colors.muted}
          value={typed}
          onChangeText={setTyped}
          autoCorrect={false}
          returnKeyType="search"
          style={styles.input}
        />
        <IconButton
          symbol="calendar"
          fallback="📅"
          label={byDate ? 'Stop searching between dates' : 'Search between dates'}
          onPress={() => setByDate((b) => !b)}
          size={20}
          tint={byDate ? colors.accent : colors.muted}
        />
      </View>
      {byDate ? (
        <View style={styles.dates}>
          <DateTimePicker
            value={from}
            mode="date"
            display="compact"
            maximumDate={to}
            onChange={(_e, d) => d && setFrom(startOfDay(d))}
            accessibilityLabel="From date"
          />
          <Text style={styles.label}>to</Text>
          <DateTimePicker
            value={to}
            mode="date"
            display="compact"
            minimumDate={from}
            maximumDate={new Date()}
            onChange={(_e, d) => d && setTo(startOfDay(d))}
            accessibilityLabel="To date"
          />
        </View>
      ) : null}
      <LogFilterBar filters={filters} onChange={setFilters} groups={groups.data ?? []} label="" />
    </>
  );

  return (
    <Screen scroll header={header}>
      {profile ? (
        <FeedList
          view="people"
          userId={profile.id}
          months
          filters={{ ...toFeedFilters(filters), ...search }}
          emptyText="No logs match."
          empty={
            narrowed
              ? undefined
              : {
                  emoji: '📒',
                  title: 'No logs yet',
                  text: 'Your group sessions show up here when they end. Log games you played elsewhere with New entry.',
                  action: { title: 'New entry', onPress: () => router.push('/log/new') },
                }
          }
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  glyph: { color: colors.accent, fontSize: 20 },
  input: { flex: 1, color: colors.text, fontSize: 16, paddingVertical: space.sm + 4 },
  dates: { flexDirection: 'row', alignItems: 'center', gap: space.sm, justifyContent: 'center' },
  label: { color: colors.text, fontSize: 16 },
});
