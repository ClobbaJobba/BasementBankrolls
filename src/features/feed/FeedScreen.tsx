import { router } from 'expo-router';
import { useState } from 'react';

import type { FeedView } from '../../api/feed';
import { listSuggestedGroups } from '../../api/groupSearch';
import { listPeopleYouMayKnow } from '../../api/people';
import { signPhotoUrls } from '../../api/photos';
import { useAsync } from '../../lib/useAsync';
import type { EmptyStateProps } from '../../ui/EmptyState';
import { Screen } from '../../ui/Screen';
import { SegmentedTabs } from '../../ui/SegmentedTabs';
import { PeopleYouMayKnowCard } from '../people/PeopleSuggestions';
import { GroupSuggestionCard } from '../search/GroupSuggestionCard';
import { FeedList } from './FeedList';
import { alternate, chunk } from './suggestions';
import type { Viewport } from './seen';

const VIEWS: readonly FeedView[] = ['all', 'sessions', 'people'];
const viewName: Record<FeedView, string> = { all: 'All', sessions: 'Sessions', people: 'Friends' };
const emptyText: Record<FeedView, string> = {
  all: 'Finished sessions from your groups, and games your friends and people you follow play, show up here.',
  sessions: 'Finished sessions from your groups show up here.',
  people: "Sessions you, your friends and people you follow play in show up here, one post per session, plus their personal logs.",
};

const findPeople = { title: 'Find people', onPress: () => router.push('/find?tab=people') };
const emptyCard: Record<FeedView, EmptyStateProps> = {
  all: { emoji: '🃏', title: 'Your feed is quiet', text: emptyText.all, action: findPeople },
  sessions: { emoji: '🎲', title: 'No sessions yet', text: emptyText.sessions, action: { title: 'Go to Groups', onPress: () => router.navigate('/') } },
  people: { emoji: '👋', title: 'Nothing from friends yet', text: emptyText.people, action: findPeople },
};

/**
 * The Feed tab, with All / Sessions / Friends pinned at the top: All (everything), Sessions (each finished session in your groups) and
 * Friends (sessions your people played in, one post each, and their personal logs). New posts come first under "Unseen"; once you've
 * scrolled past one it's remembered as seen and moves under "Old logs" next time.
 */
export function FeedScreen() {
  const [view, setView] = useState<FeedView>('all');
  const [viewport, setViewport] = useState<Viewport>({ top: 0, height: 0 });
  // Suggestions go in All only: one card about every eight posts, taking turns between people you may know and a
  // suggested group (with a photo from its latest night).
  const people = useAsync(() => listPeopleYouMayKnow(18).catch(() => []), []);
  const groups = useAsync(async () => {
    const list = await listSuggestedGroups(6).catch(() => []);
    const paths = list.flatMap((g) => (g.latest?.photoPath ? [g.latest.photoPath] : []));
    const urls = await signPhotoUrls(paths).catch((): Record<string, string> => ({}));
    return { list, urls };
  }, []);
  const suggestions =
    view === 'all'
      ? alternate(
          chunk(people.data ?? [], 6).map((group, i) => <PeopleYouMayKnowCard key={`people:${i}`} people={group} />),
          (groups.data?.list ?? []).map((g) => (
            <GroupSuggestionCard key={`group:${g.id}`} group={g} photoUrl={g.latest?.photoPath ? groups.data?.urls[g.latest.photoPath] : null} />
          )),
        )
      : undefined;

  return (
    <Screen
      scroll
      header={<SegmentedTabs<FeedView> label="View" tabs={VIEWS} value={view} onChange={setView} format={(v) => viewName[v]} />}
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
      <FeedList
        key={view}
        view={view} emptyText={emptyText[view]} empty={emptyCard[view]} viewport={viewport.height > 0 ? viewport : undefined}
        suggestions={suggestions}
      />
    </Screen>
  );
}
