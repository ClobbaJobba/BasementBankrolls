import type { FeedPost } from '../../api/feed';
import { formatMoney } from '../../lib/money';
import { pickResult } from '../../lib/results';

/** One month of games: its heading, and your net when you played and every post in it is in one currency. */
export interface MonthSection {
  key: string;
  title: string;
  posts: FeedPost[];
  count: number;
  /** Your net that month, or null when the month mixes currencies or you didn't play in it. */
  netCents: number | null;
  currency: string | null;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Splits games (already newest first) into months, by the same time the list is sorted
 * by. Your result in each post is the player whose id is yours.
 */
export function monthSections(posts: FeedPost[], userId: string): MonthSection[] {
  const sections: MonthSection[] = [];
  const played = new Set<string>();
  for (const post of posts) {
    const at = new Date(post.sortAt ?? post.endedAt);
    const key = `${at.getFullYear()}-${at.getMonth()}`;
    let section = sections[sections.length - 1];
    if (!section || section.key !== key) {
      section = { key, title: `${MONTHS[at.getMonth()]} ${at.getFullYear()}`, posts: [], count: 0, netCents: 0, currency: post.currency };
      sections.push(section);
    }
    section.posts.push(post);
    section.count += 1;
    const me = post.players.find((p) => p.userId === userId);
    if (me) played.add(key);
    if (section.currency !== post.currency) {
      section.currency = null;
      section.netCents = null;
    } else if (section.netCents !== null && me) {
      section.netCents += pickResult(me.results, 'combined');
    }
  }
  return sections.map((s) => (played.has(s.key) ? s : { ...s, netCents: null }));
}

/** "+$185.00 · 6 games", or just "6 games" when there's no net to show. */
export function monthSummary(s: MonthSection): string {
  const count = `${s.count} ${s.count === 1 ? 'game' : 'games'}`;
  return s.netCents === null || s.currency === null ? count : `${formatMoney(s.netCents, s.currency, { sign: true })} · ${count}`;
}
