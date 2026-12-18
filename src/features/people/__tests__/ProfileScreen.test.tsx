import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ProfileScreen } from '../ProfileScreen';
import { followUser, getProfileResults, getProfileSessions, getProfileTotals, getProfileView, sendFriendRequest } from '../../../api/people';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: 'u2' }),
  useFocusEffect: () => undefined,
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/account', () => ({ blockUser: jest.fn(), reportUser: jest.fn() }));
jest.mock('../../../api/people', () => ({
  getProfileView: jest.fn(),
  getProfileTotals: jest.fn(),
  getProfileSessions: jest.fn(),
  getProfileResults: jest.fn(),
  sendFriendRequest: jest.fn(),
  followUser: jest.fn(),
  cancelFriendRequest: jest.fn(),
  removeFollower: jest.fn(),
  removeFriend: jest.fn(),
  respondFriendRequest: jest.fn(),
  unfollowUser: jest.fn(),
}));

const base = {
  id: 'u2', username: 'bob', displayName: 'Bob', avatarUrl: null, bio: null, visibility: 'private', isMe: false,
  access: 'none', isFriend: false, friendRequest: null, following: null, followsMe: false,
  friendsCount: 3, followersCount: 5, followingCount: 1,
};

beforeEach(() => {
  jest.clearAllMocks();
  (getProfileTotals as jest.Mock).mockResolvedValue([]);
  (getProfileSessions as jest.Mock).mockResolvedValue([]);
  (getProfileResults as jest.Mock).mockResolvedValue([]);
});

const result = (session: string, cents: number, stake: number, day: number) => ({
  session_id: session, is_personal: false, currency: 'USD', game_kind: 'poker_cash',
  started_at: `2026-12-0${day}T20:00:00Z`, ended_at: `2026-12-0${day}T22:00:00Z`, result_cents: cents, stake_cents: stake, rebuys: 0,
});

test('a private profile shows counts but no results, and offers friend and follow', async () => {
  (getProfileView as jest.Mock).mockResolvedValue(base);
  (sendFriendRequest as jest.Mock).mockResolvedValue('requested');
  (followUser as jest.Mock).mockResolvedValue('pending');
  await render(<ProfileScreen />);
  expect(await screen.findByText(/This profile is private/)).toBeTruthy();
  expect(screen.getByText('5')).toBeTruthy();
  expect(getProfileTotals).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Add friend' }));
  await waitFor(() => expect(sendFriendRequest).toHaveBeenCalledWith('u2'));
  await fireEvent.press(screen.getByRole('button', { name: 'Follow' }));
  await waitFor(() => expect(followUser).toHaveBeenCalledWith('u2'));
});

test('followers see all-time stats first, and the sessions behind a button', async () => {
  (getProfileView as jest.Mock).mockResolvedValue({ ...base, access: 'follower', following: 'active' });
  (getProfileTotals as jest.Mock).mockResolvedValue([{ currency: 'USD', game_kind: 'poker_cash', result_cents: 1500 }]);
  (getProfileResults as jest.Mock).mockResolvedValue([result('s1', 1000, 2000, 1), result('s2', 500, 1000, 2)]);
  (getProfileSessions as jest.Mock).mockResolvedValue([
    {
      sessionId: null, name: null, groupName: 'Friday', isPersonal: false, currency: 'USD', startedAt: '2026-12-01T20:00:00Z', endedAt: null,
      results: { poker_cash: 1000 }, details: { poker_cash: { buyInCents: 2000, cashOutCents: 3000 } }, playerCount: 3,
      others: [{ name: 'Unknown Player 1', results: { poker_cash: -1000 }, details: { poker_cash: { buyInCents: 2000, cashOutCents: 1000 } } }],
    },
  ]);
  await render(<ProfileScreen />);
  expect(await screen.findByText('+$15.00')).toBeTruthy();
  expect(screen.getByText('100%')).toBeTruthy(); // win rate
  expect(screen.getByText('$30.00')).toBeTruthy(); // total logged
  expect(screen.queryByText(/Unknown Player 1/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Following ✓' })).toBeTruthy();

  await fireEvent.press(screen.getByRole('radio', { name: 'Sessions' }));
  expect(screen.getByText(/Friday/)).toBeTruthy();
  expect(screen.getByText(/In \$20\.00 · out \$30\.00 · 3 players/)).toBeTruthy();
  expect(screen.getByText(/Unknown Player 1/)).toBeTruthy();
  expect(screen.getByText('In $20.00 · out $10.00')).toBeTruthy();
  expect(screen.queryByText('100%')).toBeNull();
});

test('the bio shows under the counts, even on a private profile', async () => {
  (getProfileView as jest.Mock).mockResolvedValue({ ...base, bio: 'Plays every Friday. Never folds.' });
  await render(<ProfileScreen />);
  expect(await screen.findByText('Plays every Friday. Never folds.')).toBeTruthy();
  expect(screen.queryByRole('radio', { name: 'Sessions' })).toBeNull();
  expect(getProfileResults).not.toHaveBeenCalled();
});

test('your own profile has Edit profile instead of the friend and follow buttons', async () => {
  const { router } = jest.requireMock('expo-router');
  (getProfileView as jest.Mock).mockResolvedValue({ ...base, isMe: true, access: 'full' });
  await render(<ProfileScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Edit profile' }));
  expect(router.push).toHaveBeenCalledWith('/account');
  expect(screen.queryByRole('button', { name: 'Add friend' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Compare with me' })).toBeNull();
});

test('Compare with me opens the rivalry screen', async () => {
  const { router } = jest.requireMock('expo-router');
  (getProfileView as jest.Mock).mockResolvedValue(base);
  await render(<ProfileScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Compare with me' }));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/rival/[id]', params: { id: 'u2' } });
});
