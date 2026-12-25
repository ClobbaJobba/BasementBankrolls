import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { getGroupBoard, type BoardRow, type GroupBoard, type Season } from '../../../api/groupPage';
import { colors } from '../../../ui/theme';
import { LeaderboardSection } from '../LeaderboardSection';
import { periodSpan } from '../PeriodChips';
import { DEFAULT_TIERS } from '../tiers';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/groupPage', () => ({ getGroupBoard: jest.fn() }));
const load = getGroupBoard as jest.Mock;

const row = (name: string, place: number, results: Record<string, number>, extra: Partial<BoardRow> = {}): BoardRow => ({
  who: name,
  userId: name,
  name,
  username: name.toLowerCase(),
  avatar: null,
  nights: 2,
  place,
  cents: Object.values(results).reduce((a, b) => a + b, 0),
  results,
  move: null,
  ...extra,
});
const board = (rows: BoardRow[], extra: Partial<GroupBoard> = {}): GroupBoard => ({
  view: 'full',
  topOnly: false,
  nights: rows.length > 0 ? 2 : 0,
  firstNight: '2026-03-05T20:00:00Z',
  players: rows.length,
  rows,
  hidden: [],
  ...extra,
});
const day = 24 * 3600 * 1000;
const season = (name: string, from: number, to: number): Season => ({
  id: name,
  name,
  startsOn: '2027-01-04',
  endsOn: '2027-03-19',
  startsAt: new Date(Date.now() + from * day).toISOString(),
  endsAt: new Date(Date.now() + to * day).toISOString(),
  nights: 3,
  leader: 'Jess',
});

beforeEach(() => load.mockReset());

test('starts on all time without a season, and 30D asks from 30 days ago', async () => {
  load.mockResolvedValue(board([]));
  await render(<LeaderboardSection groupId="g1" currency="USD" seasons={[]} />);
  expect(await screen.findByText('No finished nights in this period yet.')).toBeTruthy();
  expect(load).toHaveBeenLastCalledWith('g1', { from: null, to: null });
  await fireEvent.press(screen.getByRole('radio', { name: 'Last 30 days' }));
  await waitFor(() => expect(load.mock.lastCall[1].from).not.toBeNull());
});

test('starts on the season that is on, and the sheet switches to another or all time', async () => {
  load.mockResolvedValue(board([row('Ryan', 1, { poker_cash: 500 })]));
  const [on, old] = [season('Winter', -10, 50), season('Fall', -100, -20)];
  await render(<LeaderboardSection groupId="g1" currency="USD" seasons={[on, old]} />);
  expect(await screen.findByText('Winter ▾')).toBeTruthy();
  expect(load).toHaveBeenCalledWith('g1', { from: on.startsAt, to: on.endsAt });
  await fireEvent.press(screen.getByRole('radio', { name: 'Winter, choose a season or dates' }));
  expect(await screen.findByText(/won by Jess/)).toBeTruthy();
  expect(await screen.findByText('2 nights since March 2026')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Fall' }));
  expect(await screen.findByText('Fall ▾')).toBeTruthy();
  await waitFor(() => expect(load).toHaveBeenLastCalledWith('g1', { from: old.startsAt, to: old.endsAt }));
});

test('ranks everyone with places moved, and switches to one game', async () => {
  load.mockResolvedValue(
    board([row('Alice', 1, { poker_cash: 1500, flips: -300 }, { move: 2 }), row('Bob', 2, { flips: 300 }, { move: -1 }), row('Cy', 3, { poker_cash: -1500 })]),
  );
  await render(<LeaderboardSection groupId="g1" currency="USD" seasons={[]} myId="Bob" />);
  expect(await screen.findByRole('button', { name: /^1\. Alice, up 2, \+\$12\.00/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /^2\. Bob, you, down 1/ })).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Flips' }));
  expect(screen.getByRole('button', { name: /^1\. Bob/ })).toBeTruthy();
  expect(screen.getByText('+$3.00')).toHaveStyle({ color: colors.win });
  expect(screen.getByText('-$3.00')).toHaveStyle({ color: colors.loss });
  expect(screen.queryByText('Cy')).toBeNull();
});

test('members see tiers beside players with at least 2 nights, once 3 are ranked', async () => {
  load.mockResolvedValue(
    board([row('Alice', 1, { poker_cash: 1500 }), row('New', 2, { poker_cash: 900 }, { nights: 1 }), row('Bob', 3, { poker_cash: 0 }), row('Cy', 4, { poker_cash: -2400 })]),
  );
  await render(<LeaderboardSection groupId="g1" currency="USD" seasons={[]} tiers={DEFAULT_TIERS} />);
  expect(await screen.findByRole('button', { name: /^1\. Alice, .*2 nights, Shark$/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /^2\. New, .*1 night$/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /^4\. Cy, .*Rebuilding$/ })).toBeTruthy();
  expect(screen.getByText('🦈')).toBeTruthy();
});

test('private players are listed apart, and a lone one leaves only the top places', async () => {
  load.mockResolvedValue(
    board([row('Alice', 1, { poker_cash: 1500 })], { topOnly: true, hidden: [{ who: 'mo', userId: 'mo', name: '@mo_money', username: 'mo_money', avatar: null, nights: 6 }] }),
  );
  await render(<LeaderboardSection groupId="g1" currency="USD" seasons={[]} />);
  expect(await screen.findByRole('button', { name: '@mo_money, 6 nights, stats private' })).toBeTruthy();
  expect(screen.getByText(/Only the top places show here/)).toBeTruthy();
});

test('shows the first 10, and View more shows the rest', async () => {
  load.mockResolvedValue(board(Array.from({ length: 12 }, (_, i) => row(`Player ${i}`, i + 1, { poker_cash: 1200 - i * 100 }))));
  await render(<LeaderboardSection groupId="g1" currency="USD" seasons={[]} />);
  expect(await screen.findByText('Player 9')).toBeTruthy();
  expect(screen.queryByText('Player 10')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: '+ View more' }));
  expect(screen.getByText('Player 11')).toBeTruthy();
});

test('custom dates include all of the last day', () => {
  const span = periodSpan({ kind: 'custom', from: new Date(2027, 0, 4, 15), to: new Date(2027, 0, 10, 9) }, new Date());
  expect(span).toEqual({ from: new Date(2027, 0, 4).toISOString(), to: new Date(2027, 0, 11).toISOString() });
  expect(periodSpan({ kind: 'ytd' }, new Date(2027, 5, 1)).from).toBe(new Date(2027, 0, 1).toISOString());
});

test('ranks only: places without amounts, except yours, and no tiers', async () => {
  load.mockResolvedValue(
    board([row('Alice', 1, {}, { cents: null }), row('Bob', 2, { poker_cash: -700, flips: 200 }), row('Cy', 3, {}, { cents: null })], { view: 'ranks' }),
  );
  await render(<LeaderboardSection groupId="g1" currency="USD" seasons={[]} myId="Bob" tiers={[{ badge: '🦈', name: 'Shark' }, { badge: '🐟', name: 'Fish' }]} />);
  expect(await screen.findByLabelText(/^1\. Alice, 2 nights$/)).toBeTruthy();
  expect(screen.getByText('-$5.00')).toBeTruthy();
  expect(screen.getAllByText(/\$/)).toHaveLength(1);
  expect(screen.queryByText('🦈')).toBeNull();
  expect(screen.queryByRole('radio', { name: /Flips/ })).toBeNull();
  expect(screen.getByText(/you see places and your own result/)).toBeTruthy();
});

test('own numbers only: just your row, without a place', async () => {
  load.mockResolvedValue(board([row('Bob', 1, { poker_cash: -700 }, { place: null })], { view: 'own' }));
  await render(<LeaderboardSection groupId="g1" currency="USD" seasons={[]} myId="Bob" />);
  expect(await screen.findByLabelText(/^Bob, you/)).toBeTruthy();
  expect(screen.queryByText('1')).toBeNull();
  expect(screen.getByText(/you only see your own/)).toBeTruthy();
});
