import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { getProfileView } from '../../../api/people';
import { getRivalrySessions } from '../../../api/stats';
import { RivalryScreen } from '../RivalryScreen';

let mockParams: Record<string, string> = { id: 'bob' };
jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { display_name: 'Lucas', avatar_url: null } }) }));
jest.mock('../../../api/people', () => ({ getProfileView: jest.fn() }));
jest.mock('../../../api/stats', () => ({ ...jest.requireActual('../../../api/stats'), getRivalrySessions: jest.fn() }));
jest.mock('../../../lib/shareImage', () => ({
  captureImage: jest.fn(),
  saveToPhotos: jest.fn(),
  sendImage: jest.fn(),
  SHARE_IMAGE: { width: 1080, height: 1920 },
  SQUARE_IMAGE: { width: 1080, height: 1080 },
}));

const sessions = getRivalrySessions as jest.Mock;
const day = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000).toISOString();
const shared = (p: Record<string, unknown>) => ({
  session_id: 's1', title: 'Friday night', started_at: day(10), ended_at: day(10), group_id: 'g1', group_name: 'Friday',
  currency: 'USD', my_result_cents: 0, their_result_cents: 0, ...p,
});

beforeEach(() => {
  mockParams = { id: 'bob' };
  (getProfileView as jest.Mock).mockReset().mockResolvedValue({ id: 'bob', displayName: 'Bob', username: 'bob', avatarUrl: null });
  sessions.mockReset().mockResolvedValue([
    shared({ session_id: 's1', ended_at: day(10), my_result_cents: 3000, their_result_cents: -2000 }),
    shared({ session_id: 's2', ended_at: day(5), title: 'Sunday', my_result_cents: -1000, their_result_cents: 500 }),
    shared({ session_id: 's3', ended_at: day(2), my_result_cents: 1500, their_result_cents: 1000 }),
  ]);
});

test('shows the record, both nets, best and worst nights, the graph and the shared sessions', async () => {
  await render(<RivalryScreen />);
  expect(await screen.findByText('2–1')).toBeTruthy();
  expect(screen.getByText("You're 2–1 vs Bob")).toBeTruthy();
  expect(screen.getAllByText('+$35.00').length).toBeGreaterThan(0);
  expect(screen.getAllByText('-$5.00').length).toBeGreaterThan(0);
  expect(screen.getByText('Ahead by $50.00')).toBeTruthy();
  expect(screen.getByText('Behind by $15.00')).toBeTruthy();
  expect(screen.getByText('You vs Bob · 2–1')).toBeTruthy();
  expect(screen.getByText('Sunday', { exact: false })).toBeTruthy();
  // From a profile there's no time frame, so it starts at All time.
  expect(sessions).toHaveBeenCalledWith('bob', {}, null);
});

test('keeps the time frame and game type it was opened with from Stats', async () => {
  mockParams = { id: 'bob', period: '30d', kind: 'poker_cash' };
  await render(<RivalryScreen />);
  await screen.findByText('2–1');
  expect(sessions).toHaveBeenCalledWith('bob', { from: expect.any(String) }, 'poker_cash');
  await fireEvent.press(screen.getByRole('radio', { name: 'All time' }));
  await waitFor(() => expect(sessions).toHaveBeenLastCalledWith('bob', {}, 'poker_cash'));
});

test('says so when you have no shared sessions', async () => {
  sessions.mockResolvedValue([]);
  await render(<RivalryScreen />);
  expect(await screen.findByText(/You and Bob haven’t finished a session together/)).toBeTruthy();
});

test('a blocked or deleted person is not available', async () => {
  sessions.mockRejectedValue(Object.assign(new Error('invalid_user'), { code: 'P0001', message: 'invalid_user' }));
  await render(<RivalryScreen />);
  expect(await screen.findByText('This rivalry isn’t available.')).toBeTruthy();
});
