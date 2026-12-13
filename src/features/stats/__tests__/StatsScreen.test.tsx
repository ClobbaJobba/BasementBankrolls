import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { getMyTotals } from '../../../api/stats';
import { StatsScreen } from '../StatsScreen';

jest.mock('expo-router', () => ({ useFocusEffect: () => undefined }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/stats', () => ({ ...jest.requireActual('../../../api/stats'), getMyTotals: jest.fn() }));

const totals = getMyTotals as jest.Mock;

beforeEach(() => {
  totals.mockReset().mockResolvedValue([
    { group_id: 'g1', group_name: 'Friday', currency: 'USD', game_kind: 'poker_cash', result_cents: 2500, is_personal: false },
    { group_id: 'p1', group_name: 'Personal', currency: 'USD', game_kind: 'poker_cash', result_cents: -1000, is_personal: true },
  ]);
});

test('says Bankroll, shows your total, and defaults to the past year', async () => {
  await render(<StatsScreen />);
  expect(screen.getByText('Bankroll')).toBeTruthy();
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
  expect(screen.getByText('-$10.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Groups' }));
  expect(screen.getByText('+$25.00')).toBeTruthy();
});
