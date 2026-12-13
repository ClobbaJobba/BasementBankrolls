import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

import { getFeed, type FeedPost as Post } from '../../api/feed';
import { signPhotoUrls } from '../../api/photos';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { Screen } from '../../ui/Screen';
import { ErrorView, Loading } from '../../ui/StateViews';
import { Body } from '../../ui/Title';
import { FeedPost } from './FeedPost';

const PAGE = 20;

async function withUrls(posts: Post[]) {
  const paths = posts.flatMap((p) => p.players.flatMap((pl) => pl.photos.map((ph) => ph.path)));
  return { posts, urls: await signPhotoUrls(paths) };
}

/** The Feed tab: finished sessions from your groups, friends and people you follow. */
export function FeedScreen() {
  const { profile } = useAuth();
  const first = useAsync(async () => withUrls(await getFeed(undefined, PAGE)), []);
  const [more, setMore] = useState<{ posts: Post[]; urls: Record<string, string>; done: boolean }>({ posts: [], urls: {}, done: false });
  const [loadingMore, setLoadingMore] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void first.reload();
      setMore({ posts: [], urls: {}, done: false });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (first.loading && !first.data) return <Loading />;
  if (!first.data) return <ErrorView onRetry={first.reload} />;

  const posts = [...first.data.posts, ...more.posts];
  const urls = { ...first.data.urls, ...more.urls };
  const canLoadMore = first.data.posts.length === PAGE && !more.done;

  async function loadMore() {
    const last = posts[posts.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const next = await withUrls(await getFeed(last.endedAt, PAGE));
      setMore((m) => ({ posts: [...m.posts, ...next.posts], urls: { ...m.urls, ...next.urls }, done: next.posts.length < PAGE }));
    } finally {
      setLoadingMore(false);
    }
  }

  const refresh = () => {
    setMore({ posts: [], urls: {}, done: false });
    void first.reload();
  };

  return (
    <Screen scroll>
      {posts.length === 0 ? (
        <Body muted>Finished sessions from your groups, friends and people you follow show up here.</Body>
      ) : null}
      {posts.map((p) => (
        <FeedPost key={`${p.kind}:${p.sessionId ?? ''}:${p.endedAt}:${p.players[0]?.userId ?? ''}`} post={p} urls={urls} myUserId={profile?.id ?? null} onChange={refresh} />
      ))}
      {canLoadMore ? <Button title="Load more" variant="secondary" onPress={loadMore} busy={loadingMore} /> : null}
    </Screen>
  );
}
