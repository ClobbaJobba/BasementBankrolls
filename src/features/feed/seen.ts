import type { FeedPost } from '../../api/feed';

/** The visible part of the scroll view: how far it's scrolled and how tall it is. */
export interface Viewport {
  top: number;
  height: number;
}

/** Posts you haven't seen (as of when the feed loaded) first, then the ones you have. */
export function splitBySeen<T extends Pick<FeedPost, 'seen'>>(posts: T[]): { unseen: T[]; seen: T[] } {
  return { unseen: posts.filter((p) => p.seen === false), seen: posts.filter((p) => p.seen !== false) };
}

/**
 * Posts whose bottom edge has come into view (so you've seen the whole post), that haven't
 * been recorded yet. `layouts` gives each post's position inside the scroll view.
 */
export function newlySeen(
  layouts: Map<string, { y: number; height: number }>,
  viewport: Viewport,
  already: Set<string>,
): string[] {
  const bottom = viewport.top + viewport.height;
  return [...layouts.entries()].filter(([key, l]) => !already.has(key) && l.height > 0 && l.y + l.height <= bottom).map(([key]) => key);
}
