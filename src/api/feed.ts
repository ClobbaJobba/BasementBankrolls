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
  photos: { id: string; path: string }[];
}

/**
 * A post: either a whole session from one of your groups ('group'), or one player's own
 * game ('person'): yours, a friend's, or someone you follow.
 */
export interface FeedPost {
  kind: 'group' | 'person';
  /** Set when you're in the session's group (or it's your own log), so you can open it. */
  sessionId: string | null;
  name: string | null;
  fallbackName: string;
  groupName: string | null;
  currency: string;
  startedAt: string;
  endedAt: string;
  /** What the list is ordered by: when the game ended, or on your Logs, when the log was made. */
  sortAt?: string;
  playerCount: number;
  players: FeedPlayer[];
  /** A personal log (a game outside the app's groups). */
  isPersonal: boolean;
  /** On a person post: everyone else at the table, named only for group members and friends. */
  others: OtherPlayer[];
}

/** Someone else at the table: "Unknown Player 1" unless you're in the group or friends with them. */
export interface OtherPlayer {
  name: string;
  results: Record<string, number>;
  details: Record<string, Record<string, number | null>>;
}

/**
 * Which posts: 'sessions' are whole-session summaries from your groups; 'people' are each
 * player's own post (you, friends and people you follow).
 */
export type FeedView = 'sessions' | 'people';

/**
 * Newest first. Pass the last post's sortAt as `before` to load the next page, and a
 * `userId` to see only that person's posts, newest made first (the Logs tab passes your own).
 */
export async function getFeed(opts: { view?: FeedView; before?: string; limit?: number; userId?: string } = {}): Promise<FeedPost[]> {
  return unwrap(
    await supabase.rpc('feed', {
      p_limit: opts.limit ?? 20,
      p_view: opts.view ?? 'sessions',
      ...(opts.before ? { p_before: opts.before } : {}),
      ...(opts.userId ? { p_user: opts.userId } : {}),
    }),
  ) as unknown as FeedPost[];
}
