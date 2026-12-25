import { supabase } from '../lib/supabase';
import { unwrap } from './rpc';

/** One player's part of a feed post. */
export interface FeedPlayer {
  userId: string | null;
  name: string;
  username: string | null;
  results: Record<string, number>;
  /** Each game's details, e.g. poker's { buyInCents, cashOutCents }. */
  details: Record<string, Record<string, number | null>>;
  log: string | null;
  /** The name this player gave their own post when they cashed out, if any. */
  title?: string | null;
  /** Their profile picture's path in 'avatars'. */
  avatar?: string | null;
  photos: { id: string; path: string }[];
  /**
   * Set when you can't see this player's numbers on a public group's night: 'private' when their
   * stats are private, 'top' when only the top places show because one player's are. 'inside'
   * is a discreet group keeping them from its own members.
   */
  statsHidden?: 'private' | 'top' | 'inside';
  /** Where they finished, when a discreet group shows places without amounts. */
  place?: number | null;
}

/**
 * A post: a whole group session ('group'), the one post it gets, with everyone at the table;
 * or a personal log ('person'): one player's own game outside groups. A group post shows in
 * your groups, when your friends or people you follow played in it, and on every player's
 * profile. If you're not in the group, players you can't name are "Unknown Player N".
 */
export interface FeedPost {
  /** Identifies the post for "seen": '<kind>:<session id>:<user id or empty>'. */
  key?: string;
  /** Whether you've scrolled past this post before. */
  seen?: boolean;
  kind: 'group' | 'person';
  /** Set when you're in the session's group (or it's your own log), so you can open it. */
  sessionId: string | null;
  name: string | null;
  fallbackName: string;
  groupName: string | null;
  /** Set when you're in the post's group, or it's public, so its name can open the group's page. */
  groupId?: string | null;
  /** The group's picture's path in 'group-pictures'. */
  groupAvatar?: string | null;
  /** How many people like this post, and whether you're one of them. */
  likes?: number;
  liked?: boolean;
  /** How many comments you can see on it. */
  comments?: number;
  currency: string;
  startedAt: string;
  endedAt: string;
  /** What the list is ordered by: when the game ended, or on your Logs, when the log was made. */
  sortAt?: string;
  playerCount: number;
  players: FeedPlayer[];
  /** A personal log (a game outside the app's groups). */
  isPersonal: boolean;
  /** On a personal log's post: everyone else at the table, named only for friends. */
  others: OtherPlayer[];
}

/** Someone else at the table: "Unknown Player 1" unless you're in the group or friends with them. */
export interface OtherPlayer {
  name: string;
  /** Set for people you can see by name, so the post can tag them and open their profile. */
  userId?: string | null;
  username?: string | null;
  avatar?: string | null;
  results: Record<string, number>;
  details: Record<string, Record<string, number | null>>;
  statsHidden?: 'private' | 'top' | 'inside';
  place?: number | null;
}

/**
 * Which posts: 'sessions' are sessions from your groups; 'people' are sessions you, friends
 * and people you follow played in (one post each) and their personal logs; 'all' is both.
 */
export type FeedView = 'sessions' | 'people' | 'all';

/** Filters for You > Sessions. Empty lists mean "any". */
export interface FeedFilters {
  gameKinds?: string[];
  /** Personal logs (outside groups). With groupIds, either matches; with neither, everything. */
  personal?: boolean;
  groupIds?: string[];
  /** Sessions that started in [from, to), as ISO times. */
  from?: string;
  to?: string;
  /** Key words in the session's name or the note. */
  query?: string;
}

/**
 * Newest first. Pass the last post's sortAt as `before` to load the next page, and a
 * `userId` to see only that person's posts, newest made first (You > Sessions passes your own).
 */
export async function getFeed(
  opts: { view?: FeedView; before?: string; limit?: number; userId?: string; filters?: FeedFilters } = {},
): Promise<FeedPost[]> {
  return unwrap(
    await supabase.rpc('feed', {
      p_limit: opts.limit ?? 20,
      p_view: opts.view ?? 'sessions',
      ...(opts.before ? { p_before: opts.before } : {}),
      ...(opts.userId ? { p_user: opts.userId } : {}),
      ...(opts.filters ? { p_filters: { ...opts.filters } } : {}),
    }),
  ) as unknown as FeedPost[];
}

/**
 * The post of one group session, for lists that only know the session. Null when it isn't yours to
 * see. With `playedBy`, a session that person played (it can be in a group you've since left).
 */
export async function getSessionPost(s: { sessionId: string; groupId: string; startedAt: string | null; endedAt: string; playedBy?: string }): Promise<FeedPost | null> {
  const ms = Date.parse(s.startedAt ?? s.endedAt);
  // The feed filters by when a session started. Without that, look through the week before it ended.
  const from = s.startedAt ?? new Date(ms - 7 * 24 * 3600 * 1000).toISOString();
  const posts = await getFeed({
    view: s.playedBy ? 'people' : 'sessions',
    ...(s.playedBy ? { userId: s.playedBy } : {}),
    filters: { groupIds: [s.groupId], from, to: new Date(ms + 1).toISOString() },
    limit: 50,
  });
  return posts.find((p) => p.key === `group:${s.sessionId}:`) ?? null;
}

/** Remembers that you've scrolled past these posts (by their key). */
export async function markFeedSeen(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  unwrap(await supabase.rpc('mark_feed_seen', { p_keys: keys.slice(0, 200) }));
}

/** A comment on a post. */
export interface PostComment {
  id: string;
  userId: string;
  name: string;
  username: string | null;
  avatar: string | null;
  body: string;
  createdAt: string;
  /** In the group that played (their comments come first), or following it. */
  isMember?: boolean;
  isFollower?: boolean;
  likes?: number;
  liked?: boolean;
  /** Yours, on your own post, or on a group post in a group you run. */
  canDelete: boolean;
}

/** Likes a post (by its key), or takes your like back. */
export async function togglePostLike(key: string): Promise<{ liked: boolean; likes: number }> {
  return unwrap(await supabase.rpc('toggle_post_like', { p_key: key })) as unknown as { liked: boolean; likes: number };
}

/** Likes a comment, or takes your like back. */
export async function toggleCommentLike(id: string): Promise<PostComment> {
  return unwrap(await supabase.rpc('toggle_comment_like', { p_comment: id })) as unknown as PostComment;
}

/** A post's comments: the group's members first, then everyone else, each oldest first. */
export async function getPostComments(key: string): Promise<PostComment[]> {
  return unwrap(await supabase.rpc('post_comments', { p_key: key })) as unknown as PostComment[];
}

export async function addPostComment(key: string, body: string): Promise<PostComment> {
  return unwrap(await supabase.rpc('add_post_comment', { p_key: key, p_body: body })) as unknown as PostComment;
}

export async function deletePostComment(id: string): Promise<void> {
  unwrap(await supabase.rpc('delete_post_comment', { p_comment: id }));
}
