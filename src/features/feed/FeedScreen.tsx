import { useState } from 'react';

import type { FeedView } from '../../api/feed';
import { Chips } from '../../ui/Chips';
import { Screen } from '../../ui/Screen';
import { FeedList } from './FeedList';
import type { Viewport } from './seen';

const VIEWS: readonly FeedView[] = ['all', 'sessions', 'people'];
const viewName: Record<FeedView, string> = { all: 'All', sessions: 'Sessions', people: 'Friends' };
const emptyText: Record<FeedView, string> = {
  all: 'Finished sessions from your groups, and games your friends and people you follow play, show up here.',
  sessions: 'Finished sessions from your groups show up here.',
  people: "Your own games, and your friends' and people you follow, show up here after each session.",
};

/**
 * The Feed tab: All (everything), Sessions (each finished session in your groups) and
 * Friends (each player's own post). New posts come first under "Unseen"; once you've
 * scrolled past one it's remembered as seen and moves under "Old logs" next time.
 */
export function FeedScreen() {
  const [view, setView] = useState<FeedView>('all');
  const [viewport, setViewport] = useState<Viewport>({ top: 0, height: 0 });
  return (
    <Screen
      scroll
      scrollProps={{
        scrollEventThrottle: 250,
        onScroll: (e) => {
          const top = e.nativeEvent.contentOffset.y;
          setViewport((v) => (Math.abs(v.top - top) < 40 ? v : { ...v, top }));
        },
        onLayout: (e) => {
          const height = e.nativeEvent.layout.height;
          setViewport((v) => ({ ...v, height }));
        },
      }}
    >
      <Chips<FeedView> label="View" options={VIEWS} value={view} onChange={setView} format={(v) => viewName[v]} />
      <FeedList key={view} view={view} emptyText={emptyText[view]} viewport={viewport.height > 0 ? viewport : undefined} />
    </Screen>
  );
}
