import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { colors } from '../../../ui/theme';
import { LeaderboardSection } from '../LeaderboardSection';
import { getGroupLeaderboard } from '../../../api/stats';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/stats', () => ({ getGroupLeaderboard: jest.fn() }));
const load = getGroupLeaderboard as jest.Mock;

const rows = [
  { user_id: 'a', display_name: 'Alice', sessions_played: 2, game_kind: 'poker_cash', result_cents: 1500 },
  { user_id: 'a', display_name: 'Alice', sessions_played: 2, game_kind: 'flips', result_cents: -300 },
  { user_id: 'b', display_name: 'Bob', sessions_played: 1, game_kind: 'flips', result_cents: 300 },
];

beforeEach(() => load.mockReset());

test('shows combined results this week, and switches to flips', async () => {
  load.mockResolvedValue(rows);
  await render(<LeaderboardSection groupId="g1" currency="USD" />);
  expect(await screen.findByText('1. Alice')).toBeTruthy();
  expect(screen.getByText('+$12.00')).toBeTruthy();
  expect(load.mock.calls[0][1].from).toBeInstanceOf(Date);

  await fireEvent.press(screen.getByRole('radio', { name: 'Flips' }));
  expect(screen.getByText('1. Bob')).toBeTruthy();
  expect(screen.getByText('+$3.00')).toBeTruthy();
});

test('all time asks without a start date', async () => {
  load.mockResolvedValue([]);
  await render(<LeaderboardSection groupId="g1" currency="USD" />);
  expect(await screen.findByText('No finished sessions in this period yet.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'All time' }));
  await waitFor(() => expect(load).toHaveBeenLastCalledWith('g1', { from: null, to: null }));
});

test('wins are green with a plus, losses are red', async () => {
  load.mockResolvedValue(rows);
  await render(<LeaderboardSection groupId="g1" currency="USD" />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'Flips' }));
  expect(screen.getByText('+$3.00')).toHaveStyle({ color: colors.win });
  expect(screen.getByText('-$3.00')).toHaveStyle({ color: colors.loss });
});

test('shows the top 5, and View more shows the rest', async () => {
  load.mockResolvedValue(
    Array.from({ length: 7 }, (_, i) => ({ user_id: `u${i}`, display_name: `P${i}`, sessions_played: 1, game_kind: 'poker_cash', result_cents: 100 * (7 - i) })),
  );
  await render(<LeaderboardSection groupId="g1" currency="USD" />);
  expect(await screen.findByText('5. P4')).toBeTruthy();
  expect(screen.queryByText('6. P5')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: '+ View more' }));
  expect(screen.getByText('7. P6')).toBeTruthy();
});

test('weekly is the past 7 days', () => {
  const { leaderboardWindow } = jest.requireActual('../LeaderboardSection');
  const w = leaderboardWindow('week', new Date(2026, 11, 14, 9));
  expect(w.from).toEqual(new Date(2026, 11, 7, 9));
});

const threeRanked = [
  { user_id: 'a', display_name: 'Alice', sessions_played: 2, game_kind: 'poker_cash', result_cents: 1500 },
  { user_id: 'b', display_name: 'Bob', sessions_played: 1, game_kind: 'poker_cash', result_cents: 0 },
  { user_id: 'c', display_name: 'Cara', sessions_played: 3, game_kind: 'poker_cash', result_cents: -1500 },
];

test('with 3 or more ranked players, each tier is its own section', async () => {
  load.mockResolvedValue(threeRanked);
  await render(<LeaderboardSection groupId="g1" currency="USD" />);
  expect(await screen.findByText('🦈 Shark')).toBeTruthy();
  expect(screen.getByText('♠️ Regular')).toBeTruthy();
  expect(screen.getByText('🧱 Rebuilding')).toBeTruthy();
  expect(screen.queryByText('🔥 Grinder')).toBeNull();
  expect(screen.getAllByRole('header')).toHaveLength(3);
});

test("a group's own tier names and emoji are used", async () => {
  load.mockResolvedValue(threeRanked);
  const tiers = ['Whale', 'Shark', 'Tuna', 'Minnow', 'Bait'].map((name, i) => ({ name, badge: ['🐳', '🦈', '🐟', '🐠', '🪱'][i] }));
  await render(<LeaderboardSection groupId="g1" currency="USD" tiers={tiers} />);
  expect(await screen.findByText('🐳 Whale')).toBeTruthy();
  expect(screen.getByText('🐟 Tuna')).toBeTruthy();
  expect(screen.getByText('🪱 Bait')).toBeTruthy();
});

test('monthly needs 2 sessions to be ranked; the rest show under Not ranked yet', async () => {
  load.mockResolvedValue([
    { user_id: 'a', display_name: 'Alice', sessions_played: 2, game_kind: 'poker_cash', result_cents: 1500 },
    { user_id: 'b', display_name: 'Bob', sessions_played: 1, game_kind: 'poker_cash', result_cents: 3000 },
    { user_id: 'c', display_name: 'Cara', sessions_played: 2, game_kind: 'poker_cash', result_cents: 0 },
    { user_id: 'd', display_name: 'Dan', sessions_played: 4, game_kind: 'poker_cash', result_cents: -1500 },
  ]);
  await render(<LeaderboardSection groupId="g1" currency="USD" />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'Monthly' }));
  expect(await screen.findByText('1. Alice')).toBeTruthy();
  expect(screen.getByText('3. Dan')).toBeTruthy();
  expect(screen.getByText('Not ranked yet')).toBeTruthy();
  expect(screen.getByText('Bob')).toBeTruthy();
  expect(screen.getByText('1 session')).toBeTruthy();
});
