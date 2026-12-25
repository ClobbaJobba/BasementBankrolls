import type { FeedPost } from '../../api/feed';
import { formatMoney } from '../../lib/money';
import { pickResult } from '../../lib/results';

/** One month of games: its heading, and the net when there are results and they're all in one currency. */
export interface MonthSection<T> {
  key: string;
  title: string;
  games: T[];
  /** Null when the month mixes currencies, or has no result to add up. */
  netCents: number | null;
  currency: string | null;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** Splits games (already newest first) into months. A null `cents` is a game they didn't play, or a result kept from you. */
export function byMonth<T>(games: T[], read: (game: T) => { at: string; cents: number | null; currency: string }): MonthSection<T>[] {
  const sections: MonthSection<T>[] = [];
  const counted = new Set<string>();
  for (const game of games) {
    const { at: when, cents, currency } = read(game);
    const at = new Date(when);
    const key = `${at.getFullYear()}-${at.getMonth()}`;
    let section = sections[sections.length - 1];
    if (!section || section.key !== key) {
      section = { key, title: `${MONTHS[at.getMonth()]} ${at.getFullYear()}`, games: [], netCents: 0, currency };
      sections.push(section);
    }
    section.games.push(game);
    if (cents !== null) counted.add(key);
    if (section.currency !== currency) {
      section.currency = null;
      section.netCents = null;
    } else if (section.netCents !== null) {
      section.netCents += cents ?? 0;
    }
  }
  return sections.map((s) => (counted.has(s.key) ? s : { ...s, netCents: null }));
}

/** One player's result in a post, or null when they weren't in it or it's kept from you. */
export function resultIn(post: FeedPost, userId: string): number | null {
  const player = post.players.find((p) => p.userId === userId);
  return player && !player.statsHidden ? pickResult(player.results, 'combined') : null;
}

/** Posts by month, by the same time the list is sorted by, with one player's net. */
export function monthSections(posts: FeedPost[], userId: string): MonthSection<FeedPost>[] {
  return byMonth(posts, (p) => ({ at: p.sortAt ?? p.endedAt, cents: resultIn(p, userId), currency: p.currency }));
}

/** "+$185.00 · 6 games", or just "6 games" when there's no net to show. */
export function monthSummary(s: Pick<MonthSection<unknown>, 'games' | 'netCents' | 'currency'>): string {
  const count = `${s.games.length} ${s.games.length === 1 ? 'game' : 'games'}`;
  return s.netCents === null || s.currency === null ? count : `${formatMoney(s.netCents, s.currency, { sign: true })} · ${count}`;
}
