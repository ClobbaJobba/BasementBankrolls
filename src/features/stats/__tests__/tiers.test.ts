import type { LeaderboardEntry } from '../leaderboard';
import { DEFAULT_TIERS, groupTiers, isDefaultTiers, tierForPosition, tierLeaderboard } from '../tiers';

const player = (name: string, cents: number, sessions = 3, game = 'poker_cash'): LeaderboardEntry => ({
  userId: name,
  displayName: name,
  sessionsPlayed: sessions,
  byGame: { [game]: cents },
});
const names = (cents: number[]) => cents.map((c, i) => player(`P${i}`, c));
const tierNames = (entries: LeaderboardEntry[], min = 1) =>
  tierLeaderboard(entries, 'combined', min).ranked.map((r) => DEFAULT_TIERS[r.tier].name);

test('small groups are placed by the middle of their slot', () => {
  expect([0, 1, 2].map((i) => tierForPosition(i, 3))).toEqual([0, 2, 4]);
  expect([0, 1, 2, 3].map((i) => tierForPosition(i, 4))).toEqual([0, 1, 3, 4]);
  expect(Array.from({ length: 10 }, (_, i) => tierForPosition(i, 10))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
});

test('three players get Shark, Regular, Rebuilding', () => {
  expect(tierNames(names([500, 0, -500]))).toEqual(['Shark', 'Regular', 'Rebuilding']);
});

test('ten players get two per tier', () => {
  expect(tierNames(names([90, 70, 50, 30, 10, -10, -30, -50, -70, -90]))).toEqual([
    'Shark', 'Shark', 'Grinder', 'Grinder', 'Regular', 'Regular', 'Underdog', 'Underdog', 'Rebuilding', 'Rebuilding',
  ]);
});

test('no tiers with fewer than 3 ranked players', () => {
  const result = tierLeaderboard(names([500, -500]), 'combined', 1);
  expect(result.ranked).toEqual([]);
  expect(result.notRanked).toHaveLength(2);
});

test('players without enough sessions are not ranked', () => {
  const entries = [player('A', 900, 1), player('B', 500), player('C', 0), player('D', -500)];
  const result = tierLeaderboard(entries, 'combined', 2);
  expect(result.ranked.map((r) => r.entry.displayName)).toEqual(['B', 'C', 'D']);
  expect(result.notRanked.map((e) => e.displayName)).toEqual(['A']);
});

test('a one-game view only ranks players who played that game', () => {
  const entries = [player('A', 900, 3, 'flips'), player('B', 500), player('C', 0), player('D', -500)];
  const result = tierLeaderboard(entries, 'poker_cash', 1);
  expect(result.ranked.map((r) => r.entry.displayName)).toEqual(['B', 'C', 'D']);
  expect(result.notRanked.map((e) => e.displayName)).toEqual(['A']);
});

test('the top tier must be up and the bottom tier must be down', () => {
  expect(tierNames(names([-100, -200, -300]))).toEqual(['Grinder', 'Regular', 'Rebuilding']);
  expect(tierNames(names([300, 200, 100]))).toEqual(['Shark', 'Regular', 'Underdog']);
  expect(tierNames(names([0, 0, 0]))).toEqual(['Grinder', 'Grinder', 'Grinder']);
});

test('ties share the better tier', () => {
  expect(tierNames(names([500, 200, 200, -100, -400]))).toEqual(['Shark', 'Grinder', 'Grinder', 'Underdog', 'Rebuilding']);
});

test('a group without its own tiers uses the defaults', () => {
  expect(groupTiers(null)).toBe(DEFAULT_TIERS);
  expect(groupTiers([{ name: 'Only one', badge: '1' }])).toBe(DEFAULT_TIERS);
  expect(groupTiers([1, 2, 3, 4, 5])).toBe(DEFAULT_TIERS);
  const own = ['Whale', 'Shark', 'Tuna', 'Minnow', 'Bait'].map((name) => ({ name, badge: '🐟' }));
  expect(groupTiers(own)).toEqual(own);
  expect(isDefaultTiers(DEFAULT_TIERS)).toBe(true);
  expect(isDefaultTiers(own)).toBe(false);
});
