import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { getFeed, type FeedPost } from '../../api/feed';
import { signPhotoUrls } from '../../api/photos';
import { formatMoney, moneyTone } from '../../lib/money';
import { pickResult } from '../../lib/results';
import { formatDuration } from '../../lib/time';
import { useAsync } from '../../lib/useAsync';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { Card, SectionTitle } from '../../ui/Card';
import { EmptyState } from '../../ui/EmptyState';
import { ProfileLink } from '../../ui/ProfileLink';
import { SkeletonPost } from '../../ui/Skeleton';
import { ErrorView } from '../../ui/StateViews';
import { colors, radius, space } from '../../ui/theme';
import { PhotoCarousel } from '../feed/PhotoCarousel';
import { PostActions } from '../feed/PostParts';

const PAGE = 10;
/** Results that show before "See all N players". */
const TOP = 2;

async function load(groupId: string, limit: number, before?: string) {
  const posts = await getFeed({ view: 'sessions', filters: { groupIds: [groupId] }, limit, ...(before ? { before } : {}) });
  const urls = await signPhotoUrls(posts.flatMap((p) => p.players.flatMap((pl) => pl.photos.map((ph) => ph.path))));
  return { posts, urls };
}

/**
 * A group's finished nights as photo posts, newest first. With `limit`, just the latest few
 * under a heading and a button for the rest (`onMore`); without, all of them, a page at a time.
 */
export function GroupNightPosts({ groupId, limit, version, onMore }: { groupId: string; limit?: number; version?: number; onMore?: () => void }) {
  // One more than fits, to know whether there's anything behind "See all nights".
  const size = limit ? limit + 1 : PAGE;
  const first = useAsync(() => load(groupId, size), [groupId, size, version]);
  const [more, setMore] = useState<{ posts: FeedPost[]; urls: Record<string, string>; done: boolean }>({ posts: [], urls: {}, done: false });
  const [busy, setBusy] = useState(false);

  // Likes and comments may have changed while a post's comments were open.
  const opened = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (opened.current) {
        setMore({ posts: [], urls: {}, done: false });
        void first.reload();
      }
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
        <NightPost key={p.key} post={p} urls={urls} />
      ))}
      {limit && posts.length > limit && onMore ? <Button title="See all nights" variant="secondary" onPress={onMore} /> : null}
      {!limit && first.data.posts.length === PAGE && !more.done ? <Button title="Load more" variant="secondary" onPress={() => void loadMore()} busy={busy} /> : null}
    </>
  );
}

/** What a night is called: its own name, else a title a player gave it, else "Thursday night". */
export function nightHeadline(post: Pick<FeedPost, 'name' | 'players' | 'startedAt'>): string {
  return (
    post.name?.trim() ||
    post.players.find((p) => p.title?.trim())?.title?.trim() ||
    `${new Date(post.startedAt).toLocaleDateString('en-US', { weekday: 'long' })} night`
  );
}

/** One night: headline, when, photos, the top results (all of them after a tap), and comments and likes. */
function NightPost({ post, urls }: { post: FeedPost; urls: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const day = new Date(post.startedAt).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const photos = post.players.flatMap((p) => p.photos.flatMap((ph) => (urls[ph.path] ? [{ key: ph.id, url: urls[ph.path], label: null }] : [])));
  // Best first; players without a result to show come last.
  const players = [...post.players].sort(
    (a, b) => Number(!!a.statsHidden) - Number(!!b.statsHidden) || pickResult(b.results, 'combined') - pickResult(a.results, 'combined'),
  );
  const headline = nightHeadline(post);
  return (
    <Card onPress={post.sessionId ? () => router.push(`/session/${post.sessionId}`) : undefined} label={post.sessionId ? `Open ${headline}` : undefined}>
      <View style={styles.head}>
        <Text style={styles.headline} accessibilityRole="header">
          {headline}
        </Text>
        <Text style={styles.when}>
          {[day, `${post.playerCount} players`, post.endedAt !== post.startedAt ? formatDuration(post.startedAt, post.endedAt) : null].filter(Boolean).join(' · ')}
        </Text>
      </View>
      <PhotoCarousel photos={photos} counter />
      <View style={styles.results}>
        {(open ? players : players.slice(0, TOP)).map((p, i) => {
          const cents = pickResult(p.results, 'combined');
          const tone = moneyTone(cents);
          return (
            <View key={p.userId ?? `${p.name}:${i}`} style={[styles.row, i > 0 && styles.divider]}>
              {p.statsHidden ? null : <Text style={[styles.place, i === 0 && styles.gold]}>{i + 1}</Text>}
              <View style={styles.flex}>
                <ProfileLink userId={p.userId} name={p.name} style={styles.name} />
                {open && p.log ? <Text style={styles.log}>{p.log}</Text> : null}
              </View>
              {p.statsHidden === 'private' ? (
                <Badge title="Stats private" tone="muted" />
              ) : p.statsHidden ? null : (
                <Text style={[styles.money, tone && { color: colors[tone] }]}>{formatMoney(cents, post.currency, { sign: true })}</Text>
              )}
            </View>
          );
        })}
        {players.length > TOP ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={open ? 'Show fewer players' : `See all ${players.length} players`}
            accessibilityState={{ expanded: open }}
            onPress={() => setOpen((o) => !o)}
            style={({ pressed }) => [styles.row, styles.divider, pressed && styles.pressed]}
          >
            <Text style={[styles.more, styles.flex]}>{open ? 'Show fewer' : `See all ${players.length} players`}</Text>
            <Text style={styles.more}>{open ? '⌃' : '›'}</Text>
          </Pressable>
        ) : null}
      </View>
      <PostActions post={post} />
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { gap: 2 },
  headline: { color: colors.text, fontSize: 20, fontWeight: '800' },
  when: { color: colors.muted, fontSize: 14 },
  results: { borderRadius: radius.sm, backgroundColor: colors.background, paddingHorizontal: space.sm + 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, paddingVertical: space.sm + 2 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  pressed: { opacity: 0.6 },
  flex: { flex: 1, gap: 2 },
  place: { color: colors.muted, fontSize: 15, fontWeight: '800' },
  gold: { color: colors.accent },
  name: { color: colors.text, fontSize: 15.5 },
  log: { color: colors.muted, fontSize: 14, fontStyle: 'italic' },
  money: { color: colors.text, fontSize: 15.5, fontWeight: '700', fontVariant: ['tabular-nums'] },
  more: { color: colors.muted, fontSize: 15 },
});
