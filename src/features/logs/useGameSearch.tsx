import DateTimePicker from '@react-native-community/datetimepicker';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import type { FeedFilters } from '../../api/feed';
import { IconButton } from '../../ui/IconButton';
import { colors, radius, space } from '../../ui/theme';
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
 * The top of a list of past games, the same on You > Sessions and a group's Nights: a search box
 * (key words in the name or note; the calendar adds a date range) over the Game types menu.
 * With `groups` there's a Groups menu too; a group's own page leaves it out. `calendar: false`
 * drops the calendar, for a page with its own way to pick dates.
 */
export function useGameSearch({ placeholder, groups, calendar = true }: { placeholder: string; groups?: { id: string; name: string }[]; calendar?: boolean }): {
  bar: ReactNode;
  /** What was picked, ready for the feed. */
  filters: FeedFilters;
  /** Whether anything is picked or typed. */
  narrowed: boolean;
} {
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

  const bar = (
    <View style={styles.bar}>
      <View style={styles.search}>
        <SymbolView name="magnifyingglass" size={18} tintColor={colors.accent} fallback={<Text style={styles.glyph}>⌕</Text>} />
        <TextInput
          accessibilityLabel={placeholder}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          value={typed}
          onChangeText={setTyped}
          autoCorrect={false}
          returnKeyType="search"
          style={styles.input}
        />
        {calendar ? (
          <IconButton
            symbol="calendar"
            fallback="📅"
            label={byDate ? 'Stop searching between dates' : 'Search between dates'}
            onPress={() => setByDate((b) => !b)}
            size={20}
            tint={byDate ? colors.accent : colors.muted}
          />
        ) : null}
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
      <LogFilterBar filters={filters} onChange={setFilters} groups={groups} label="" />
    </View>
  );
  return { bar, filters: { ...toFeedFilters(filters), ...search }, narrowed };
}

const styles = StyleSheet.create({
  bar: { gap: space.sm },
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
