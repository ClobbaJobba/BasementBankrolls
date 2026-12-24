import { pickResult, type ResultView } from '../../lib/results';
import type { LeaderboardEntry } from './leaderboard';

export interface Tier {
  name: string;
  badge: string;
}

/** The default leaderboard tiers, best first. The order matters: index 0 is the top fifth. */
export const DEFAULT_TIERS: readonly Tier[] = [
  { name: 'Shark', badge: '🦈' },
  { name: 'Grinder', badge: '🔥' },
  { name: 'Regular', badge: '♠️' },
  { name: 'Underdog', badge: '🐶' },
  { name: 'Rebuilding', badge: '🧱' },
];

/** Longest tier name and badge a group can save (the database checks the same). */
export const MAX_TIER_NAME = 20;
export const MAX_TIER_BADGE = 16;

/**
 * A group's tier labels from `groups.tiers`: the group's own five, or the defaults when it
 * has none (or the saved value isn't five name/badge pairs).
 */
export function groupTiers(saved: unknown): readonly Tier[] {
  if (!Array.isArray(saved) || saved.length !== DEFAULT_TIERS.length) return DEFAULT_TIERS;
  const ok = saved.every(
    (t: unknown) =>
      typeof t === 'object' && t !== null && typeof (t as Tier).name === 'string' && typeof (t as Tier).badge === 'string',
  );
  return ok ? (saved as Tier[]) : DEFAULT_TIERS;
}

/** True when these labels are the same as the defaults. */
export function isDefaultTiers(tiers: readonly Tier[]): boolean {
  return tiers.every((t, i) => t.name === DEFAULT_TIERS[i].name && t.badge === DEFAULT_TIERS[i].badge);
}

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

/** Places a player by the middle of their slot, so small groups split fairly (3 players: Shark, Regular, Rebuilding). */
export function tierForPosition(position: number, players: number): TierIndex {
  return Math.min(BOTTOM, Math.floor(((position + 0.5) / players) * 5)) as TierIndex;
}

/**
 * Splits an already sorted leaderboard into tiers by fifths.
 *
 * - Players with fewer than `minSessions` sessions, or no result in a one-game view, aren't ranked.
 * - Tiers only show with at least 3 ranked players; otherwise `ranked` is empty.
 * - Players with the same result share the better tier.
 * - The top tier must be up and the bottom tier must be down; otherwise they move to the nearest middle tier.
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
