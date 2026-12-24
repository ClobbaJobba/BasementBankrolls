import { router } from 'expo-router';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import type { PictureBucket } from '../../api/avatars';
import { togglePostLike, type FeedPost } from '../../api/feed';
import { Avatar } from '../../ui/Avatar';
import { ProfileLink } from '../../ui/ProfileLink';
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
  badgeTone = 'accent',
}: {
  avatarName: string;
  avatarPath?: string | null;
  bucket?: PictureBucket;
  /** The bold line: usually a ProfileLink or the group's name. */
  name: ReactNode;
  /** The grey line: the date, and the group (which can be a link to it). */
  sub: ReactNode;
  /** A small gold tag after the name, e.g. "Session recap". */
  badge?: string;
  /** Gold for sessions, grey for personal logs. */
  badgeTone?: 'accent' | 'muted';
}) {
  return (
    <View style={styles.header}>
      <Avatar name={avatarName} path={avatarPath} bucket={bucket} size={44} />
      <View style={styles.headerText}>
        <View style={styles.nameLine}>
          <Text style={styles.name} numberOfLines={1}>
            {name}
          </Text>
          {badge ? <Text style={[styles.badge, badgeTone === 'muted' && styles.badgeMuted]}>{badge}</Text> : null}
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

export interface BoardRow {
  key: string;
  name: string;
  /** Tags the player: their name opens their profile. Null for yourself or an unknown player. */
  userId?: string | null;
  username?: string | null;
  avatar?: string | null;
  /** Their numbers, e.g. "In $20.00 · out $35.00". */
  detail?: string | null;
  result: string;
  tone?: 'win' | 'loss';
  title?: string | null;
  log?: string | null;
  /** Their place on a ranked board, or null for none (their result is hidden). */
  place?: number | null;
}

/** How many players show before the list scrolls. */
export const BOARD_ROWS = 3;

/**
 * A list of players: picture, name (tapping it opens their profile), their numbers and
 * result. It's as tall as its first 3 players; the rest scroll inside it.
 */
export function PlayerBoard({
  rows,
  ranked = false,
  heading,
  onPressRow,
}: {
  rows: BoardRow[];
  ranked?: boolean;
  heading?: string;
  /** What tapping a player's row does (not their name, which opens their profile): the post opens its session. */
  onPressRow?: () => void;
}) {
  const [heights, setHeights] = useState<Record<number, number>>({});
  if (rows.length === 0) return null;
  const visible = rows.slice(0, BOARD_ROWS).map((_, i) => heights[i]);
  const scrolls = rows.length > BOARD_ROWS;
  // A fixed height (the first 3 rows), so the rest have somewhere to scroll to.
  const height = scrolls && visible.every((h) => h !== undefined) ? visible.reduce((a, b) => a + b, 0) : undefined;
  const hidden = rows.length - BOARD_ROWS;
  return (
    <View style={styles.board}>
      {heading ? <Text style={styles.boardHead}>{heading}</Text> : null}
      {/*
        The list sits inside a tappable post inside the feed's own scroll view. Each row is
        its own Pressable, so a touch starting in the list belongs to the list: a drag scrolls
        it (iOS hands the gesture to the innermost scroll view) and a tap still opens the
        session. With the post's Pressable holding the touch instead, the list wouldn't scroll.
      */}
      <ScrollView
        style={height ? { height } : null}
        scrollEnabled={scrolls}
        nestedScrollEnabled
        showsVerticalScrollIndicator
        accessibilityLabel="Players"
      >
        {rows.map((r, i) => (
          <Pressable
            key={r.key}
            onPress={onPressRow}
            disabled={!onPressRow}
            accessible={false}
            style={[styles.row, i > 0 && styles.rowDivider]}
            onLayout={
              i < BOARD_ROWS
                ? (e) => {
                    const h = e.nativeEvent.layout.height;
                    setHeights((old) => (old[i] === h ? old : { ...old, [i]: h }));
                  }
                : undefined
            }
          >
            {ranked ? <Text style={[styles.place, r.place === 1 && (r.tone === 'win' || !r.result) && styles.first]}>{r.place ?? ''}</Text> : null}
            <Avatar name={r.name} path={r.avatar} size={32} />
            <View style={styles.rowText}>
              <View style={styles.rowLine}>
                <Text style={styles.rowName} numberOfLines={1}>
                  <ProfileLink userId={r.userId} name={r.name} style={r.userId ? styles.tagged : undefined}>
                    {r.name}
                  </ProfileLink>
                  {r.username ? <Text style={styles.handle}>{`  @${r.username}`}</Text> : null}
                </Text>
                <Text style={[styles.rowResult, r.tone && { color: colors[r.tone] }]}>{r.result}</Text>
              </View>
              {r.detail ? <Text style={styles.rowDetail}>{r.detail}</Text> : null}
              {r.title ? <Text style={styles.rowTitle}>{r.title}</Text> : null}
              {r.log ? <Text style={styles.rowLog}>{r.log}</Text> : null}
            </View>
          </Pressable>
        ))}
      </ScrollView>
      {hidden > 0 ? <Text style={styles.more}>{`Scroll for ${hidden} more`}</Text> : null}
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

/** A group's name that opens the group's page, when you're in it or it's public; plain text otherwise. */
export function GroupLink({ groupId, name, style }: { groupId?: string | null; name: string; style?: StyleProp<TextStyle> }) {
  if (!groupId) return <Text style={style}>{name}</Text>;
  return (
    <Text style={style} accessibilityRole="link" accessibilityLabel={`Open group ${name}`} onPress={() => router.push(`/group/${groupId}`)}>
      {name}
    </Text>
  );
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
  board: { borderRadius: radius.sm, backgroundColor: colors.background, paddingHorizontal: space.sm, paddingVertical: space.xs },
  boardHead: { color: colors.muted, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6, paddingTop: space.xs },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, paddingVertical: space.sm },
  rowDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  place: { color: colors.muted, fontSize: 15, fontWeight: '800', width: 18, textAlign: 'center', paddingTop: 6 },
  first: { color: colors.accent },
  rowText: { flex: 1, gap: 2 },
  rowLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm },
  rowName: { color: colors.text, fontWeight: '600', flexShrink: 1 },
  tagged: { color: colors.text, fontWeight: '700' },
  handle: { color: colors.muted, fontWeight: '400', fontSize: 13 },
  rowResult: { color: colors.text, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rowDetail: { color: colors.muted, fontSize: 13 },
  rowTitle: { color: colors.text, fontWeight: '700' },
  rowLog: { color: colors.text, fontStyle: 'italic' },
  more: { color: colors.muted, fontSize: 12, textAlign: 'center', paddingBottom: space.xs },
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
  badgeMuted: { color: colors.muted, borderColor: colors.muted },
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
