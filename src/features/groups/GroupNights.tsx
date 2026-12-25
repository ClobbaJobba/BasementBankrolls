import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { Season } from '../../api/groupPage';
import type { EmptyStateProps } from '../../ui/EmptyState';
import { space } from '../../ui/theme';
import { FeedList } from '../feed/FeedList';
import { useGameSearch } from '../logs/useGameSearch';
import { PeriodChips, periodSpan, type BoardPeriod } from '../stats/PeriodChips';

/**
 * The Nights tab of a group's page: the same list as You > Sessions, for one group. A search box,
 * the Game types menu and the Leaderboard's time period row (a season, 30D, 90D, YTD, All or your
 * own dates; it starts on All), then a short row per night under a heading per month, with your
 * result and your net when you played. Tapping a row opens its post. `upcoming` (scheduled
 * nights) sits between the search and the list, and steps aside while you narrow it down.
 */
export function GroupNights({ groupId, seasons, upcoming, empty }: { groupId: string; seasons: Season[]; upcoming?: ReactNode; empty?: EmptyStateProps }) {
  const [now] = useState(() => new Date());
  const [period, setPeriod] = useState<BoardPeriod>({ kind: 'all' });
  const search = useGameSearch({ placeholder: "Search this group's nights", calendar: false });
  const { from, to } = periodSpan(period, now);
  const narrowed = search.narrowed || period.kind !== 'all';
  return (
    <>
      <View style={styles.bar}>
        {search.bar}
        <PeriodChips groupId={groupId} seasons={seasons} period={period} now={now} onChange={setPeriod} />
      </View>
      {narrowed ? null : upcoming}
      <FeedList
        view="sessions"
        months
        filters={{ ...search.filters, ...(from ? { from } : {}), ...(to ? { to } : {}), groupIds: [groupId] }}
        emptyText={narrowed ? 'No nights match.' : 'No finished nights yet.'}
        empty={narrowed ? undefined : empty}
      />
    </>
  );
}

const styles = StyleSheet.create({ bar: { gap: space.sm } });
