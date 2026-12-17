import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { PictureBucket } from '../../api/avatars';
import { togglePostLike, type FeedPost } from '../../api/feed';
import { Avatar } from '../../ui/Avatar';
import { colors, radius, space } from '../../ui/theme';

/**
 * The pieces every feed post is built from, so player posts and session recaps look like
 * one family: a header with a picture, a row of labelled numbers, and a like / comment / share bar.
 */

/** "Nov 24", or "Nov 24, 2025" when it isn't this year. */
export function postDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(d);
}

/** The top of a post: picture, a bold name line, and a grey line under it. */
export function PostHeader({
  avatarName,
  avatarPath,
  bucket,
  name,
  sub,
  badge,
}: {
  avatarName: string;
  avatarPath?: string | null;
  bucket?: PictureBucket;
  /** The bold line: usually a ProfileLink or the group's name. */
  name: ReactNode;
  sub: string;
  /** A small gold tag after the name, e.g. "Session recap". */
  badge?: string;
}) {
  return (
    <View style={styles.header}>
      <Avatar name={avatarName} path={avatarPath} bucket={bucket} size={44} />
      <View style={styles.headerText}>
        <View style={styles.nameLine}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {badge ? <Text style={styles.badge}>{badge}</Text> : null}
        </View>
        <Text style={styles.sub} numberOfLines={1}>
          {sub}
        </Text>
      </View>
    </View>
  );
}

export interface Stat {
  label: string;
  value: string;
  tone?: 'win' | 'loss' | null;
}

/** Labelled numbers side by side: "Buy in $20.00   Cash out $74.50   Time played 2h". */
export function StatRow({ stats }: { stats: Stat[] }) {
  if (stats.length === 0) return null;
  return (
    <View style={styles.stats}>
      {stats.map((s) => (
        <View key={s.label} style={styles.stat}>
          <Text style={styles.statLabel} numberOfLines={1}>
            {s.label}
          </Text>
          <Text style={[styles.statValue, s.tone ? { color: colors[s.tone] } : null]} numberOfLines={1}>
            {s.value}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Likes, with the heart filling in straight away and the count from the server once it answers. */
export function usePostLike(post: FeedPost) {
  // What you've done since the feed loaded; a reloaded feed (new counts) starts fresh.
  const [mine, setMine] = useState<{
    from: string;
    liked: boolean;
    likes: number;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const loaded = `${post.key}:${post.liked}:${post.likes}`;
  const state = mine && mine.from === loaded ? mine : { liked: !!post.liked, likes: post.likes ?? 0 };

  async function toggle() {
    if (!post.key || busy) return;
    setMine({
      from: loaded,
      liked: !state.liked,
      likes: Math.max(0, state.likes + (state.liked ? -1 : 1)),
    });
    setBusy(true);
    try {
      const next = await togglePostLike(post.key);
      setMine({ from: loaded, ...next });
    } catch {
      setMine(null);
    } finally {
      setBusy(false);
    }
  }
  return { liked: state.liked, likes: state.likes, toggle };
}

/** The bar under a post: comments, likes, and sharing the recap when there is one. */
export function PostActions({ post, onShare }: { post: FeedPost; onShare?: () => void }) {
  const like = usePostLike(post);
  const comments = post.comments ?? 0;
  const canReact = !!post.key;
  return (
    <View style={styles.actions}>
      <Action
        symbol="bubble.left"
        fallback="💬"
        label={comments === 1 ? '1 comment' : `${comments} comments`}
        count={comments}
        disabled={!canReact}
        onPress={() => router.push({ pathname: '/comments', params: { key: post.key! } })}
      />
      <Action
        symbol={like.liked ? 'heart.fill' : 'heart'}
        fallback={like.liked ? '♥' : '♡'}
        tint={like.liked ? colors.loss : colors.text}
        label={like.liked ? `Unlike, ${like.likes} likes` : `Like, ${like.likes} likes`}
        count={like.likes}
        disabled={!canReact}
        onPress={() => void like.toggle()}
      />
      {onShare ? (
        <Action symbol="arrowshape.turn.up.right" fallback="⇪" label="Share recap" onPress={onShare} />
      ) : (
        <View style={styles.actionSpacer} />
      )}
    </View>
  );
}

function Action({
  symbol,
  fallback,
  label,
  count,
  onPress,
  disabled,
  tint = colors.text,
}: {
  symbol: SFSymbol;
  fallback: string;
  label: string;
  count?: number;
  onPress(): void;
  disabled?: boolean;
  tint?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}
    >
      <SymbolView name={symbol} size={22} tintColor={tint} fallback={<Text style={[styles.fallback, { color: tint }]}>{fallback}</Text>} />
      {count !== undefined && count > 0 ? <Text style={styles.count}>{count}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.sm + 4 },
  headerText: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  name: { color: colors.text, fontSize: 17, fontWeight: '700', flexShrink: 1 },
  badge: {
    color: colors.accent,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 1,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    overflow: 'hidden',
  },
  sub: { color: colors.muted, fontSize: 14 },
  stats: { flexDirection: 'row', gap: space.md, paddingVertical: space.xs },
  stat: { flex: 1, gap: 2 },
  statLabel: { color: colors.muted, fontSize: 13, fontWeight: '600' },
  statValue: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: space.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 44,
    minHeight: 32,
  },
  actionSpacer: { minWidth: 44 },
  pressed: { opacity: 0.6 },
  fallback: { fontSize: 20 },
  count: { color: colors.muted, fontSize: 15, fontVariant: ['tabular-nums'] },
});
