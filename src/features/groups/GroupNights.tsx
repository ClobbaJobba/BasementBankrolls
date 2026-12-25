import type { ReactNode } from 'react';

import type { EmptyStateProps } from '../../ui/EmptyState';
import { FeedList } from '../feed/FeedList';
import { useGameSearch } from '../logs/useGameSearch';

/**
 * The Nights tab of a group's page: the same list as You > Sessions, for one group. A search box
 * and the Game types menu, then a short row per night under a heading per month, with your result
 * and your net when you played. Tapping a row opens its post. `upcoming` (scheduled nights) sits
 * between the search and the list, and steps aside while you search.
 */
export function GroupNights({ groupId, upcoming, empty }: { groupId: string; upcoming?: ReactNode; empty?: EmptyStateProps }) {
  const search = useGameSearch({ placeholder: "Search this group's nights" });
  return (
    <>
      {search.bar}
      {search.narrowed ? null : upcoming}
      <FeedList
        view="sessions"
        months
        filters={{ ...search.filters, groupIds: [groupId] }}
        emptyText={search.narrowed ? 'No nights match.' : 'No finished nights yet.'}
        empty={search.narrowed ? undefined : empty}
      />
    </>
  );
}
