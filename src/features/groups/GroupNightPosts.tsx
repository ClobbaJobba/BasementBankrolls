import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

import { getFeed } from '../../api/feed';
import { signPhotoUrls } from '../../api/photos';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { SkeletonPost } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { FeedPost } from '../feed/FeedPost';

async function load(groupId: string, limit: number) {
  const posts = await getFeed({ view: 'sessions', filters: { groupIds: [groupId] }, limit });
  const urls = await signPhotoUrls(posts.flatMap((p) => p.players.flatMap((pl) => pl.photos.map((ph) => ph.path))));
  return { posts, urls };
}

/**
 * A group's latest few nights, newest first, as the same posts the Feed shows, with a button for
 * the rest (`onMore` opens the Nights tab, GroupNights.tsx).
 */
export function GroupNightPosts({ groupId, limit, version, onMore }: { groupId: string; limit: number; version?: number; onMore(): void }) {
  const { profile } = useAuth();
  // One more than fits, to know whether there's anything behind "See all nights".
  const latest = useAsync(() => load(groupId, limit + 1), [groupId, limit, version]);
  const refresh = () => void latest.reload();

  // Likes and comments may have changed while a post's comments were open.
  const opened = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (opened.current) refresh();
      opened.current = true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (!latest.data) return latest.error ? <ErrorView onRetry={latest.reload} /> : <SkeletonPost />;
  const { posts, urls } = latest.data;
  if (posts.length === 0) {
    return <EmptyState emoji="🎲" title="No nights yet" text="Finished games show up here, with their photos and results." />;
  }

  return (
    <>
      <SectionTitle>Latest nights</SectionTitle>
      {posts.slice(0, limit).map((p) => (
        <FeedPost key={p.key} post={p} urls={urls} myUserId={profile?.id ?? null} onChange={refresh} />
      ))}
      {posts.length > limit ? <Button title="See all nights" variant="secondary" onPress={onMore} /> : null}
    </>
  );
}
