import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

import { getFeed, type FeedPost as Post } from '../../api/feed';
import { signPhotoUrls } from '../../api/photos';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { SectionTitle } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { SkeletonPost } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { FeedPost } from '../feed/FeedPost';

const PAGE = 10;

async function load(groupId: string, limit: number, before?: string) {
  const posts = await getFeed({ view: 'sessions', filters: { groupIds: [groupId] }, limit, ...(before ? { before } : {}) });
  const urls = await signPhotoUrls(posts.flatMap((p) => p.players.flatMap((pl) => pl.photos.map((ph) => ph.path))));
  return { posts, urls };
}

/**
 * A group's finished nights, newest first, as the same posts the Feed shows. With `limit`, just the latest few
 * under a heading and a button for the rest (`onMore`); without, all of them, a page at a time.
 */
export function GroupNightPosts({ groupId, limit, version, onMore }: { groupId: string; limit?: number; version?: number; onMore?: () => void }) {
  const { profile } = useAuth();
  // One more than fits, to know whether there's anything behind "See all nights".
  const size = limit ? limit + 1 : PAGE;
  const first = useAsync(() => load(groupId, size), [groupId, size, version]);
  const [more, setMore] = useState<{ posts: Post[]; urls: Record<string, string>; done: boolean }>({ posts: [], urls: {}, done: false });
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    setMore({ posts: [], urls: {}, done: false });
    void first.reload();
  };

  // Likes and comments may have changed while a post's comments were open.
  const opened = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (opened.current) refresh();
      opened.current = true;
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (!first.data) return first.error ? <ErrorView onRetry={first.reload} /> : <SkeletonPost />;
  const posts = [...first.data.posts, ...more.posts];
  const urls = { ...first.data.urls, ...more.urls };
  if (posts.length === 0) {
    return <EmptyState emoji="🎲" title="No nights yet" text="Finished games show up here, with their photos and results." />;
  }

  async function loadMore() {
    const last = posts[posts.length - 1];
    setBusy(true);
    try {
      const next = await load(groupId, PAGE, last.sortAt ?? last.endedAt);
      setMore((m) => ({ posts: [...m.posts, ...next.posts], urls: { ...m.urls, ...next.urls }, done: next.posts.length < PAGE }));
    } catch {
      // The button stays, to try again.
    } finally {
      setBusy(false);
    }
  }

  const shown = limit ? posts.slice(0, limit) : posts;
  return (
    <>
      {limit ? <SectionTitle>Latest nights</SectionTitle> : null}
      {shown.map((p) => (
        <FeedPost key={p.key} post={p} urls={urls} myUserId={profile?.id ?? null} onChange={refresh} />
      ))}
      {limit && posts.length > limit && onMore ? <Button title="See all nights" variant="secondary" onPress={onMore} /> : null}
      {!limit && first.data.posts.length === PAGE && !more.done ? <Button title="Load more" variant="secondary" onPress={() => void loadMore()} busy={busy} /> : null}
    </>
  );
}
