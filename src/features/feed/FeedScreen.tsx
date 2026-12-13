import { useState } from 'react';

import type { FeedView } from '../../api/feed';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { FeedList } from './FeedList';

const VIEWS: readonly FeedView[] = ['sessions', 'people'];
const viewName: Record<FeedView, string> = { sessions: 'Sessions', people: 'Friends' };
const emptyText: Record<FeedView, string> = {
  sessions: 'Finished sessions from your groups show up here.',
  people: "Your own games, and your friends' and people you follow, show up here after each session.",
};

/**
 * The Feed tab, with two views: Sessions (a summary of each finished session in your groups)
 * and Friends (each player's own post: yours, friends' and people you follow).
 */
export function FeedScreen() {
  const [view, setView] = useState<FeedView>('sessions');
  return (
    <Screen scroll>
      <Chips<FeedView> label="Show" options={VIEWS} value={view} onChange={setView} format={(v) => viewName[v]} />
      <FeedList key={view} view={view} emptyText={emptyText[view]} />
    </Screen>
  );
}
