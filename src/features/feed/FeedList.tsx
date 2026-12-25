import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getFeed, markFeedSeen, type FeedFilters, type FeedPost as Post, type FeedView } from '../../api/feed';
import { signPhotoUrls } from '../../api/photos';
import { sessionsIHosted } from '../../api/sessions';
import { useAuth } from '../../lib/auth';
import { useAsync } from '../../lib/useAsync';
import { Button } from '../../ui/Button';
import { EmptyState, type EmptyStateProps } from '../../ui/EmptyState';
import { SkeletonPost } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { Body } from '../../ui/Title';
import { GameRow } from '../logs/GameRow';
import { monthSections, monthSummary } from '../logs/months';
import { FeedPost } from './FeedPost';
import { newlySeen, splitBySeen, type Viewport } from './seen';

const PAGE = 20;
/** A suggestion card goes after every this many posts. */
export const SUGGEST_EVERY = 8;

async function withUrls(posts: Post[], hostedBy?: string) {
  const paths = posts.flatMap((p) => p.players.flatMap((pl) => pl.photos.map((ph) => ph.path)));
  const ids = posts.flatMap((p) => (p.sessionId && !p.isPersonal ? [p.sessionId] : []));
  const [urls, hosted] = await Promise.all([
    signPhotoUrls(paths),
    // Only a badge, so the list still shows if this fails.
    hostedBy ? sessionsIHosted(hostedBy, ids).catch(() => []) : Promise.resolve([] as string[]),
  ]);
  return { posts, urls, hosted };
}

const postKey = (p: Post) => p.key ?? `${p.kind}:${p.sessionId ?? ''}:${p.endedAt}:${p.players[0]?.userId ?? ''}`;

/**
 * A page of feed posts with "Load more". Used by the Feed tab, You > Sessions and a group's Nights.
 * With `viewport` (the Feed), posts you haven't seen come first under "Unseen", and each is
 * remembered as seen once you've scrolled to its bottom; the rest sit under "Old logs".
 */
export function FeedList({
  view,
  userId,
  emptyText,
  empty,
  filters,
  viewport,
  months,
  suggestions,
}: {
  view: FeedView;
  userId?: string;
  emptyText: string;
  /** With nothing to show: this friendly card instead of the plain emptyText line. */
  empty?: EmptyStateProps;
  /** Short rows under a heading per month, with your net that month and the count (You > Sessions, a group's Nights). */
  months?: boolean;
  filters?: FeedFilters;
  viewport?: Viewport;
  /** Suggestion cards, one after every SUGGEST_EVERY posts (never first); with no posts, they fill the feed. */
  suggestions?: ReactNode[];
}) {
  const { profile } = useAuth();
  const myId = profile?.id;
  const filterKey = JSON.stringify(filters ?? {});
  const first = useAsync(async () => withUrls(await getFeed({ view, userId, filters, limit: PAGE }), months ? myId : undefined), [view, userId, filterKey, months && myId]);
  const [more, setMore] = useState<{ posts: Post[]; urls: Record<string, string>; hosted: string[]; done: boolean }>({ posts: [], urls: {}, hosted: [], done: false });
  const [loadingMore, setLoadingMore] = useState(false);

  const refresh = useCallback(() => {
    setMore({ posts: [], urls: {}, hosted: [], done: false });
    void first.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, userId, filterKey]);

  useFocusEffect(refresh);

  // Seen tracking: where each unseen post sits, and which we've already sent.
  const layouts = useRef(new Map<string, { y: number; height: number }>());
  const sent = useRef(new Set<string>());
  const pending = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = useCallback(() => {
    const keys = [...pending.current];
    pending.current.clear();
    if (keys.length) void markFeedSeen(keys).catch(() => keys.forEach((k) => sent.current.delete(k)));
  }, []);
  useEffect(() => {
    if (!viewport) return;
    for (const key of newlySeen(layouts.current, viewport, sent.current)) {
      sent.current.add(key);
      pending.current.add(key);
    }
    if (pending.current.size && !timer.current) {
      timer.current = setTimeout(() => {
        timer.current = null;
        flush();
      }, 800);
    }
  });
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      flush();
    },
    [flush],
  );

  // Placeholder posts the size of the real ones, until the first page comes back.
  if (first.loading && !first.data) {
    return (
      <>
        <SkeletonPost />
        <SkeletonPost />
      </>
    );
  }
  if (!first.data) return <ErrorView onRetry={first.reload} />;

  const posts = [...first.data.posts, ...more.posts];
  const urls = { ...first.data.urls, ...more.urls };
  const hosted = new Set([...first.data.hosted, ...more.hosted]);
  const canLoadMore = first.data.posts.length === PAGE && !more.done;

  async function loadMore() {
    const last = posts[posts.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const next = await withUrls(await getFeed({ view, userId, filters, before: last.sortAt ?? last.endedAt, limit: PAGE }), months ? myId : undefined);
      setMore((m) => ({ posts: [...m.posts, ...next.posts], urls: { ...m.urls, ...next.urls }, hosted: [...m.hosted, ...next.hosted], done: next.posts.length < PAGE }));
    } finally {
      setLoadingMore(false);
    }
  }

  // One suggestion card after every SUGGEST_EVERY posts; `n` is where the post is drawn, from 1 (0: no card).
  const slots = suggestions ?? [];
  const afterPost = (n: number) => {
    const slot = n > 0 && n % SUGGEST_EVERY === 0 ? slots[n / SUGGEST_EVERY - 1] : undefined;
    return slot ? <View key={`suggestion:${n}`}>{slot}</View> : null;
  };

  const render = (p: Post, track: boolean, n = 0) => [
    <View
      key={postKey(p)}
      onLayout={
        track && p.key
          ? (e) => layouts.current.set(p.key!, { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height })
          : undefined
      }
    >
      <FeedPost post={p} urls={urls} myUserId={profile?.id ?? null} onChange={refresh} tagKind={!!userId} />
    </View>,
    afterPost(n),
  ];

  if (posts.length === 0) {
    const fallback = empty ? <EmptyState {...empty} /> : <Body muted>{emptyText}</Body>;
    if (slots.length === 0) return fallback;
    return (
      <>
        {fallback}
        {slots.map((slot, i) => (
          <View key={`suggestion:${i}`}>{slot}</View>
        ))}
      </>
    );
  }

  if (!viewport && months && myId) {
    return (
      <>
        {monthSections(posts, myId).map((m) => (
          <View key={m.key} style={styles.month}>
            <View style={styles.monthHead} accessibilityRole="header">
              <Text style={styles.monthTitle}>{m.title}</Text>
              <Text style={[styles.monthSummary, m.netCents ? { color: m.netCents > 0 ? colors.win : colors.loss } : null]}>{monthSummary(m)}</Text>
            </View>
            <View style={styles.rows}>
              {m.posts.map((p, i) => (
                <GameRow key={postKey(p)} post={p} userId={myId} showGroup={!!userId} hosted={!!p.sessionId && hosted.has(p.sessionId)} first={i === 0}>
                  {render(p, false)}
                </GameRow>
              ))}
            </View>
          </View>
        ))}
        {canLoadMore ? <Button title="Load more" variant="secondary" onPress={loadMore} busy={loadingMore} /> : null}
      </>
    );
  }

  if (!viewport) {
    return (
      <>
        {posts.map((p, i) => render(p, false, i + 1))}
        {canLoadMore ? <Button title="Load more" variant="secondary" onPress={loadMore} busy={loadingMore} /> : null}
      </>
    );
  }

  const { unseen, seen } = splitBySeen(posts);
  return (
    <>
      {unseen.length > 0 ? <Divider text={`Unseen · ${unseen.length}`} /> : <Text style={styles.caughtUp}>{"You're all caught up"}</Text>}
      {unseen.map((p, i) => render(p, true, i + 1))}
      {seen.length > 0 ? <Divider text="Old logs" /> : null}
      {seen.map((p, i) => render(p, false, unseen.length + i + 1))}
      {canLoadMore ? <Button title="Load more" variant="secondary" onPress={loadMore} busy={loadingMore} /> : null}
    </>
  );
}

function Divider({ text }: { text: string }) {
  return (
    <View style={styles.divider} accessibilityRole="header">
      <View style={styles.line} />
      <Text style={styles.dividerText}>{text}</Text>
      <View style={styles.line} />
    </View>
  );
}

const styles = StyleSheet.create({
  month: { gap: space.sm },
  rows: {
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  monthHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginTop: space.xs },
  monthTitle: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  monthSummary: { color: colors.muted, fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  caughtUp: { color: colors.win, fontSize: 15, fontWeight: '700', textAlign: 'center', paddingVertical: space.sm },
});
