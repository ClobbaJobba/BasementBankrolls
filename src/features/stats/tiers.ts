import { pickResult, type ResultView } from '../../lib/results';
import type { LeaderboardEntry } from './leaderboard';

/** Leaderboard tiers, best first. The order matters: index 0 is the top fifth. */
export const TIERS = [
  { name: 'Shark', badge: '🦈' },
  { name: 'Grinder', badge: '🔥' },
  { name: 'Regular', badge: '♠️' },
  { name: 'Fish', badge: '🐟' },
  { name: 'ATM', badge: '💵' },
] as const;

export type TierIndex = 0 | 1 | 2 | 3 | 4;

/** No tiers until at least this many players are ranked. */
export const MIN_RANKED_PLAYERS = 3;

export interface TieredEntry {
  entry: LeaderboardEntry;
  cents: number;
  tier: TierIndex;
}

export interface TieredLeaderboard {
  /** Ranked players in leaderboard order, each with a tier. Empty when tiers are off. */
  ranked: TieredEntry[];
  /** Players who haven't played enough in this period, best first. */
  notRanked: LeaderboardEntry[];
}

const BOTTOM: TierIndex = 4;

/** Places a player by the middle of their slot, so small groups split fairly (3 players: Shark, Regular, ATM). */
export function tierForPosition(position: number, players: number): TierIndex {
  return Math.min(BOTTOM, Math.floor(((position + 0.5) / players) * 5)) as TierIndex;
}

/**
 * Splits an already sorted leaderboard into tiers by fifths.
 *
 * - Players with fewer than `minSessions` sessions, or no result in a one-game view, aren't ranked.
 * - Tiers only show with at least 3 ranked players; otherwise `ranked` is empty.
 * - Players with the same result share the better tier.
 * - A Shark must be up and an ATM must be down; otherwise they move to the nearest middle tier.
 */
export function tierLeaderboard(sorted: LeaderboardEntry[], view: ResultView, minSessions: number): TieredLeaderboard {
  const isRanked = (e: LeaderboardEntry) =>
    e.sessionsPlayed >= minSessions && (view === 'combined' || e.byGame[view] !== undefined);
  const rankedEntries = sorted.filter(isRanked);
  const notRanked = sorted.filter((e) => !isRanked(e));
  if (rankedEntries.length < MIN_RANKED_PLAYERS) return { ranked: [], notRanked: sorted };

  const n = rankedEntries.length;
  const ranked: TieredEntry[] = [];
  rankedEntries.forEach((entry, i) => {
    const cents = pickResult(entry.byGame, view);
    const prev = ranked[i - 1];
    // Ties share the tier of the first (best-placed) player with that result.
    let tier = prev && prev.cents === cents ? prev.tier : tierForPosition(i, n);
    if (tier === 0 && cents <= 0) tier = 1;
    if (tier === BOTTOM && cents >= 0) tier = 3;
    ranked.push({ entry, cents, tier });
  });
  return { ranked, notRanked };
}
