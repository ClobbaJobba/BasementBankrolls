import { fireEvent, render, screen } from '@testing-library/react-native';

import { friendMatches, PeopleScreen } from '../PeopleScreen';
import { listFriends, listIncomingRequests } from '../../../api/people';
import { getMyResults } from '../../../api/stats';
import { colors } from '../../../ui/theme';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-symbols', () => ({ SymbolView: ({ fallback }: { fallback: unknown }) => fallback }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({
  useAuth: () => ({ profile: { id: 'me', username: 'me', display_name: 'Me', visibility: 'private', avatar_url: null }, refreshProfile: jest.fn() }),
}));
jest.mock('../../../api/avatars', () => ({ avatarUrl: () => null, pickAvatar: jest.fn(), setAvatar: jest.fn(), removeAvatar: jest.fn() }));
jest.mock('../../../api/stats', () => ({ getMyResults: jest.fn() }));
jest.mock('../../../api/people', () => ({
  listIncomingRequests: jest.fn(),
  listFriends: jest.fn(),
}));

beforeEach(() => {
  (getMyResults as jest.Mock).mockResolvedValue([
    { session_id: 's1', currency: 'USD', game_kind: 'poker_cash', started_at: '2026-12-01T18:00:00Z', ended_at: '2026-12-01T22:00:00Z', result_cents: -2500, stake_cents: 10000, rebuys: 0 },
  ]);
});

test('shows your totals, a Friend requests tab, and filters friends', async () => {
  const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
  (listIncomingRequests as jest.Mock).mockResolvedValue({ friends: [], follows: [{ id: 'u3', username: 'carol', displayName: 'Carol' }] });
  (listFriends as jest.Mock).mockResolvedValue([
    { id: 'u2', username: 'bob', displayName: 'Bob' },
    { id: 'u4', username: 'dee', displayName: 'Dee' },
  ]);
  await render(<PeopleScreen />);
  expect(await screen.findByText('-$25.00')).toHaveStyle({ color: colors.loss });
  expect(screen.getByText('Friends (2)')).toBeTruthy();
  await fireEvent.press(await screen.findByRole('button', { name: 'Friend requests, 1' }));
  expect(router.push).toHaveBeenCalledWith('/requests');
  await fireEvent.changeText(screen.getByLabelText('Search friends'), 'bo');
  expect(screen.getByText('Bob')).toBeTruthy();
  expect(screen.queryByText('Dee')).toBeNull();
});

test('Add friends opens the people search', async () => {
  const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
  (listIncomingRequests as jest.Mock).mockResolvedValue({ friends: [], follows: [] });
  (listFriends as jest.Mock).mockResolvedValue([]);
  await render(<PeopleScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Add friends' }));
  expect(router.push).toHaveBeenCalledWith('/find-people');
});

test('friend search matches names and usernames', () => {
  expect(friendMatches({ displayName: 'Bob Smith', username: 'bobby' }, '@BOBB')).toBe(true);
  expect(friendMatches({ displayName: 'Bob Smith', username: 'bobby' }, 'smi')).toBe(true);
  expect(friendMatches({ displayName: 'Bob Smith', username: 'bobby' }, 'carol')).toBe(false);
});
