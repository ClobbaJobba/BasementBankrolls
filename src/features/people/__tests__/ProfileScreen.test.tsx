import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ProfileScreen } from '../ProfileScreen';
import { followUser, getProfileSessions, getProfileTotals, getProfileView, sendFriendRequest } from '../../../api/people';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() }, Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: 'u2' }) }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/account', () => ({ blockUser: jest.fn(), reportUser: jest.fn() }));
jest.mock('../../../api/people', () => ({
  getProfileView: jest.fn(),
  getProfileTotals: jest.fn(),
  getProfileSessions: jest.fn(),
  sendFriendRequest: jest.fn(),
  followUser: jest.fn(),
  cancelFriendRequest: jest.fn(),
  removeFollower: jest.fn(),
  removeFriend: jest.fn(),
  respondFriendRequest: jest.fn(),
  unfollowUser: jest.fn(),
}));

const base = {
  id: 'u2', username: 'bob', displayName: 'Bob', avatarUrl: null, visibility: 'private', isMe: false,
  access: 'none', isFriend: false, friendRequest: null, following: null, followsMe: false,
  friendsCount: 3, followersCount: 5, followingCount: 1,
};

beforeEach(() => {
  (getProfileTotals as jest.Mock).mockResolvedValue([]);
  (getProfileSessions as jest.Mock).mockResolvedValue([]);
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

test('followers see totals and the profile owner’s own numbers', async () => {
  (getProfileView as jest.Mock).mockResolvedValue({ ...base, access: 'follower', following: 'active' });
  (getProfileTotals as jest.Mock).mockResolvedValue([{ currency: 'USD', game_kind: 'poker_cash', result_cents: 1500 }]);
  (getProfileSessions as jest.Mock).mockResolvedValue([
    {
      sessionId: null, name: null, groupName: 'Friday', isPersonal: false, currency: 'USD', startedAt: '2026-12-01T20:00:00Z', endedAt: null,
      results: { poker_cash: 1000 }, details: { poker_cash: { buyInCents: 2000, cashOutCents: 3000 } }, playerCount: 3,
      others: [{ name: 'Unknown Player 1', results: { poker_cash: -1000 }, details: { poker_cash: { buyInCents: 2000, cashOutCents: 1000 } } }],
    },
  ]);
  await render(<ProfileScreen />);
  expect(await screen.findByText('+$15.00')).toBeTruthy();
  expect(screen.getByText(/Friday/)).toBeTruthy();
  expect(screen.getByText(/In \$20\.00 · out \$30\.00 · 3 players/)).toBeTruthy();
  expect(screen.getByText(/Unknown Player 1/)).toBeTruthy();
  expect(screen.getByText('In $20.00 · out $10.00')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Following ✓' })).toBeTruthy();
});

test('Compare with me opens the rivalry screen', async () => {
  const { router } = jest.requireMock('expo-router');
  (getProfileView as jest.Mock).mockResolvedValue(base);
  await render(<ProfileScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Compare with me' }));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/rival/[id]', params: { id: 'u2' } });
});
