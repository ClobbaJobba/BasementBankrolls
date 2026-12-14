import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { listFriends } from '../../../api/people';
import { getBankrollSeries, getMyTotals } from '../../../api/stats';
import { captureImage, saveToPhotos, sendImage } from '../../../lib/shareImage';
import { StatsScreen } from '../StatsScreen';

jest.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/stats', () => ({
  ...jest.requireActual('../../../api/stats'),
  getMyTotals: jest.fn(),
  getBankrollSeries: jest.fn(),
}));
jest.mock('../../../api/people', () => ({ listFriends: jest.fn() }));
jest.mock('../../../lib/shareImage', () => ({
  captureImage: jest.fn(async () => 'file:///tmp/graph.png'),
  saveToPhotos: jest.fn(async () => 'saved'),
  sendImage: jest.fn(async () => undefined),
}));

const totals = getMyTotals as jest.Mock;
const series = getBankrollSeries as jest.Mock;
const friends = listFriends as jest.Mock;

const point = (p: Record<string, unknown>) => ({
  user_id: 'me',
  display_name: 'Lucas',
  is_me: true,
  session_id: 's1',
  ended_at: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
  group_id: 'g1',
  group_name: 'Friday',
  currency: 'USD',
  is_personal: false,
  result_cents: 2500,
  ...p,
});

beforeEach(() => {
  totals.mockReset().mockResolvedValue([
    { group_id: 'g1', group_name: 'Friday', currency: 'USD', game_kind: 'poker_cash', result_cents: 2500, is_personal: false },
    { group_id: 'p1', group_name: 'Personal', currency: 'USD', game_kind: 'poker_cash', result_cents: -1000, is_personal: true },
  ]);
  series.mockReset().mockImplementation(async (ids: string[]) => [
    point({}),
    point({ session_id: 's2', group_id: 'g2', group_name: 'Sunday', result_cents: 500 }),
    point({ session_id: 's3', group_id: 'p1', group_name: 'Personal', is_personal: true, result_cents: -1000 }),
    ...(ids.includes('bob') ? [point({ user_id: 'bob', display_name: 'Bob', is_me: false, result_cents: -2500 })] : []),
  ]);
  friends.mockReset().mockResolvedValue([{ id: 'bob', username: 'bob', displayName: 'Bob' }]);
});

test('says Bankroll, shows your total, and defaults to the past year', async () => {
  await render(<StatsScreen />);
  expect(screen.getByRole('header', { name: 'Bankroll' })).toBeTruthy();
  expect(screen.queryByText(/Your up\/down/)).toBeNull();
  expect(await screen.findByText('+$15.00')).toBeTruthy();
  expect(screen.getByRole('radio', { name: 'Past year' }).props.accessibilityState.selected).toBe(true);
  expect(totals.mock.calls[0][0].from).toBeTruthy();
});

test('picking another time frame reloads the totals', async () => {
  await render(<StatsScreen />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Past week' }));
  await waitFor(() => expect(totals).toHaveBeenCalledTimes(2));
  const weekFrom = new Date(totals.mock.calls[1][0].from).getTime();
  expect(Date.now() - weekFrom).toBeGreaterThan(6.9 * 24 * 3600 * 1000);
  expect(Date.now() - weekFrom).toBeLessThan(7.1 * 24 * 3600 * 1000);
});

test('custom shows from and to dates', async () => {
  await render(<StatsScreen />);
  await fireEvent.press(screen.getByRole('radio', { name: 'Custom' }));
  expect(screen.getByText('From')).toBeTruthy();
  expect(screen.getByText('To')).toBeTruthy();
});

test('the Show filter splits groups from personal logs', async () => {
  await render(<StatsScreen />);
  expect(await screen.findByText('+$15.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Personal' }));
  // The totals card and the graph's legend agree.
  expect(screen.getAllByText('-$10.00')).toHaveLength(2);
  await fireEvent.press(screen.getByRole('radio', { name: 'Groups' }));
  expect(screen.getByText('+$25.00')).toBeTruthy();
});

test('the graph shows your running total and the time frame', async () => {
  await render(<StatsScreen />);
  expect(await screen.findByText('You')).toBeTruthy();
  expect(screen.getByText('3 sessions')).toBeTruthy();
  expect(screen.getByText(/Past year \(since .*\) · All/)).toBeTruthy();
  expect(series.mock.calls[0][0]).toEqual([]);
});

test('picking a friend puts them on the graph', async () => {
  await render(<StatsScreen />);
  await fireEvent.press(await screen.findByRole('checkbox', { name: 'Bob' }));
  await waitFor(() => expect(series).toHaveBeenLastCalledWith(['bob'], expect.anything()));
  expect(await screen.findByText('-$25.00')).toBeTruthy();
});

test('under Groups you can pick one group', async () => {
  await render(<StatsScreen />);
  await screen.findByText('You');
  await fireEvent.press(screen.getByRole('radio', { name: 'Groups' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Sunday' }));
  expect(screen.getByText(/· Sunday$/)).toBeTruthy();
  expect(screen.getByText('1 session')).toBeTruthy();
});

test('Send shares a picture and Save puts it in Photos', async () => {
  await render(<StatsScreen />);
  await screen.findByText('You');
  await fireEvent.press(screen.getByRole('button', { name: 'Send' }));
  await waitFor(() => expect(sendImage).toHaveBeenCalledWith('file:///tmp/graph.png'));
  await fireEvent.press(screen.getByRole('button', { name: 'Save to Photos' }));
  await waitFor(() => expect(saveToPhotos).toHaveBeenCalledWith('file:///tmp/graph.png'));
  expect(captureImage).toHaveBeenCalledTimes(2);
});
