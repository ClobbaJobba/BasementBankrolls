import { filterBySource } from '../../../api/stats';
import { pivotLeaderboard, sortLeaderboard, totalsByCurrency } from '../leaderboard';

const rows = [
  { user_id: 'a', display_name: 'Alice', sessions_played: 2, game_kind: 'poker_cash', result_cents: 1500 },
  { user_id: 'a', display_name: 'Alice', sessions_played: 2, game_kind: 'flips', result_cents: -300 },
  { user_id: 'b', display_name: 'Bob', sessions_played: 1, game_kind: 'poker_cash', result_cents: -1000 },
  { user_id: 'b', display_name: 'Bob', sessions_played: 1, game_kind: 'flips', result_cents: 300 },
  { user_id: null, display_name: 'Old Carl', sessions_played: 1, game_kind: 'poker_cash', result_cents: -500 },
];

test('one entry per player with each game separate', () => {
  const entries = pivotLeaderboard(rows);
  expect(entries).toHaveLength(3);
  expect(entries[0]).toEqual({ userId: 'a', displayName: 'Alice', sessionsPlayed: 2, byGame: { poker_cash: 1500, flips: -300 } });
});

test('the flips view orders by flips, not poker', () => {
  expect(sortLeaderboard(pivotLeaderboard(rows), 'flips').map((e) => e.displayName)).toEqual(['Bob', 'Old Carl', 'Alice']);
  expect(sortLeaderboard(pivotLeaderboard(rows), 'poker_cash').map((e) => e.displayName)).toEqual(['Alice', 'Old Carl', 'Bob']);
});

test('combined adds the games together', () => {
  expect(sortLeaderboard(pivotLeaderboard(rows), 'combined').map((e) => e.displayName)).toEqual(['Alice', 'Old Carl', 'Bob']);
});

test('totals never mix currencies', () => {
  const totals = totalsByCurrency([
    { group_id: 'g1', group_name: 'Friday', currency: 'USD', game_kind: 'poker_cash', result_cents: 1000, is_personal: false },
    { group_id: 'g2', group_name: 'Sunday', currency: 'USD', game_kind: 'poker_cash', result_cents: 500, is_personal: false },
    { group_id: 'g2', group_name: 'Sunday', currency: 'USD', game_kind: 'flips', result_cents: -200, is_personal: false },
    { group_id: 'g3', group_name: 'Toronto', currency: 'CAD', game_kind: 'poker_cash', result_cents: 700, is_personal: false },
  ]);
  expect(totals).toEqual([
    { currency: 'USD', byGame: { poker_cash: 1500, flips: -200 } },
    { currency: 'CAD', byGame: { poker_cash: 700 } },
  ]);
});

test('the Bankroll filter splits groups from personal logs', () => {
  const rows = [
    { group_id: 'g1', group_name: 'Friday', currency: 'USD', game_kind: 'poker_cash', result_cents: 1000, is_personal: false },
    { group_id: 'p1', group_name: 'Personal', currency: 'USD', game_kind: 'poker_cash', result_cents: -300, is_personal: true },
  ];
  expect(filterBySource(rows, 'all')).toHaveLength(2);
  expect(filterBySource(rows, 'groups').map((r) => r.group_id)).toEqual(['g1']);
  expect(filterBySource(rows, 'personal').map((r) => r.group_id)).toEqual(['p1']);
});
