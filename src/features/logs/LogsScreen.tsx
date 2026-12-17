import DateTimePicker from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import type { FeedFilters } from '../../api/feed';
import { listMyGroups } from '../../api/groups';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { Screen } from '../../ui/Screen';
import { TextField } from '../../ui/TextField';
import { colors, space } from '../../ui/theme';
import { Title } from '../../ui/Title';
import { FeedList } from '../feed/FeedList';
import { LogFilterBar } from '../filters/LogFilterBar';
import { NO_FILTERS, toFeedFilters, type LogFilters } from '../filters/logFilters';
import { startOfDay } from '../stats/bankrollRange';

/** What Search existing adds to the filters: key words, and optionally a date range (whole days). */
export function searchFilters(search: { query: string; byDate: boolean; from: Date; to: Date }): FeedFilters {
  const end = startOfDay(search.to);
  end.setDate(end.getDate() + 1);
  return {
    ...(search.query.trim() ? { query: search.query.trim() } : {}),
    ...(search.byDate ? { from: startOfDay(search.from).toISOString(), to: end.toISOString() } : {}),
  };
}

/**
 * The Logs tab: New entry (a personal log), Search existing (key words and dates), and your
 * logs, newest made first, filtered by game type and by personal logs or groups.
 */
export function LogsScreen() {
  const { profile } = useAuth();
  const groups = useAsync(listMyGroups, []);
  const [filters, setFilters] = useState<LogFilters>(NO_FILTERS);
  const [searchOpen, setSearchOpen] = useState(false);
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

  const search = searchOpen ? searchFilters({ query, byDate, from, to }) : {};
  const searching = Object.keys(search).length > 0;

  return (
    <Screen scroll>
      <Title>Logs</Title>
      <View style={styles.actions}>
        <View style={styles.flex}>
          <Button title="New entry" onPress={() => router.push('/log/new')} />
        </View>
        <View style={styles.flex}>
          <Button title={searchOpen ? 'Close search' : 'Search existing'} variant="secondary" onPress={() => setSearchOpen((o) => !o)} />
        </View>
      </View>
      {searchOpen ? (
        <Card>
          <TextField label="Key words" placeholder="In the name or the note" value={typed} onChangeText={setTyped} autoCorrect={false} />
          <View style={styles.line}>
            <Text style={styles.label}>Between dates</Text>
            <Switch value={byDate} onValueChange={setByDate} accessibilityLabel="Search between dates" />
          </View>
          {byDate ? (
            <View style={styles.line}>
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
        </Card>
      ) : null}
      <SectionTitle>Your logs</SectionTitle>
      <LogFilterBar filters={filters} onChange={setFilters} groups={groups.data ?? []} />
      {profile ? (
        <FeedList
          view="people"
          userId={profile.id}
          filters={{ ...toFeedFilters(filters), ...search }}
          emptyText={
            searching || filters.gameKinds.length || filters.sources.length
              ? 'No logs match.'
              : 'Your group sessions show up here when they end. Tap New entry for games you played elsewhere.'
          }
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: space.sm },
  flex: { flex: 1 },
  line: { flexDirection: 'row', alignItems: 'center', gap: space.sm, justifyContent: 'space-between' },
  label: { color: colors.text, fontSize: 16 },
});
