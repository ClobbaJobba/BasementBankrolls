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
 * A post: either a whole session from one of your groups ('group'), or one friend's or
 * followed person's game from a group you're not in ('person').
 */
export interface FeedPost {
  kind: 'group' | 'person';
  /** Set for group posts, so you can open the session. */
  sessionId: string | null;
  name: string | null;
  fallbackName: string;
  groupName: string | null;
  currency: string;
  startedAt: string;
  endedAt: string;
  playerCount: number;
  players: FeedPlayer[];
}

/** Newest first. Pass the last post's endedAt to load the next page. */
export async function getFeed(before?: string, limit = 20): Promise<FeedPost[]> {
  return unwrap(
    await supabase.rpc('feed', { p_limit: limit, ...(before ? { p_before: before } : {}) }),
  ) as unknown as FeedPost[];
}
