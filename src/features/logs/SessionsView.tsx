import { router } from 'expo-router';
import type { ReactNode } from 'react';

import { listMyGroups } from '../../api/groups';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Screen } from '../../ui/Screen';
import { FeedList } from '../feed/FeedList';
import { useGameSearch } from './useGameSearch';

/**
 * You > Sessions: every game you've played, in your groups or outside them. Pinned at the top:
 * the You tab's sections (`tabs`), a search box (key words in the name or note; the calendar
 * adds a date range) and the Game types and Groups menus. Under it, a short row per game,
 * newest made first, under a heading per month with its net. Tapping a row opens its post.
 */
export function SessionsView({ tabs }: { tabs?: ReactNode }) {
  const { profile } = useAuth();
  const groups = useAsync(listMyGroups, []);
  const search = useGameSearch({ placeholder: 'Search your games', groups: groups.data ?? [] });

  return (
    <Screen scroll header={
        <>
          {tabs}
          {search.bar}
        </>
      }>
      {profile ? (
        <FeedList
          view="people"
          userId={profile.id}
          months
          filters={search.filters}
          emptyText="No games match."
          empty={
            search.narrowed
              ? undefined
              : {
                  emoji: '📒',
                  title: 'No games yet',
                  text: 'Your group sessions show up here when they end. Add games you played elsewhere with +.',
                  action: { title: 'Add an outside game', onPress: () => router.push('/log/new') },
                }
          }
        />
      ) : null}
    </Screen>
  );
}
