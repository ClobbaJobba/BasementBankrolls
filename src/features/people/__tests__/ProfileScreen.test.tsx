import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { Linking } from 'react-native';

import { followButton, ProfileScreen } from '../ProfileScreen';
import { getPaymentAccounts } from '../../../api/paymentAccounts';
import { followUser, getProfileResults, getProfileTotals, getProfileView, unfollowUser } from '../../../api/people';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: 'u2' }),
  useFocusEffect: () => undefined,
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../feed/FeedList', () => {
  const { Text } = jest.requireActual('react-native');
  return { FeedList: ({ view, userId }: { view: string; userId: string }) => <Text>{`posts:${view}:${userId}`}</Text> };
});
jest.mock('../../../api/paymentAccounts', () => ({ getPaymentAccounts: jest.fn() }));
jest.mock('../../../api/account', () => ({ blockUser: jest.fn(), reportUser: jest.fn() }));
jest.mock('../../../api/people', () => ({
  getProfileView: jest.fn(),
  getProfileTotals: jest.fn(),
  getProfileResults: jest.fn(),
  followUser: jest.fn(),
  removeFollower: jest.fn(),
  unfollowUser: jest.fn(),
}));

const base = {
  id: 'u2', username: 'bob', displayName: 'Bob', avatarUrl: null, bio: null, visibility: 'private', isMe: false,
  access: 'none', isFriend: false, friendRequest: null, following: null, followsMe: false,
  friendsCount: 3, followersCount: 5, followingCount: 1,
};

beforeEach(() => {
  jest.clearAllMocks();
  (getPaymentAccounts as jest.Mock).mockResolvedValue(null);
  (getProfileTotals as jest.Mock).mockResolvedValue([]);
  (getProfileResults as jest.Mock).mockResolvedValue([]);
});

const result = (session: string, cents: number, stake: number, day: number) => ({
  session_id: session, is_personal: false, currency: 'USD', game_kind: 'poker_cash',
  started_at: `2026-12-0${day}T20:00:00Z`, ended_at: `2026-12-0${day}T22:00:00Z`, result_cents: cents, stake_cents: stake, rebuys: 0,
});

test('a private profile shows counts but no results, and one Follow button', async () => {
  (getProfileView as jest.Mock).mockResolvedValue(base);
  (followUser as jest.Mock).mockResolvedValue('pending');
  await render(<ProfileScreen />);
  expect(await screen.findByText(/This profile is private/)).toBeTruthy();
  expect(screen.getByText('5')).toBeTruthy();
  expect(getProfileTotals).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Add friend' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Follow' }));
  await waitFor(() => expect(followUser).toHaveBeenCalledWith('u2'));
});

test('the button reads Follow, Follow back, Requested, Following or Friends', () => {
  const v = { following: null, followsMe: false, isFriend: false } as const;
  expect(followButton(v).title).toBe('Follow');
  expect(followButton({ ...v, followsMe: true }).title).toBe('Follow back');
  expect(followButton({ ...v, following: 'pending' }).title).toBe('Requested');
  expect(followButton({ ...v, following: 'active' }).title).toBe('Following');
  expect(followButton({ following: 'active', followsMe: true, isFriend: true }).title).toBe('Friends ✓');
});

test('a pending request is withdrawn with one tap', async () => {
  (getProfileView as jest.Mock).mockResolvedValue({ ...base, following: 'pending' });
  await render(<ProfileScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Requested' }));
  await waitFor(() => expect(unfollowUser).toHaveBeenCalledWith('u2'));
});

test('followers see all-time stats first, and the sessions behind a button', async () => {
  (getProfileView as jest.Mock).mockResolvedValue({ ...base, access: 'follower', following: 'active' });
  (getProfileTotals as jest.Mock).mockResolvedValue([{ currency: 'USD', game_kind: 'poker_cash', result_cents: 1500 }]);
  (getProfileResults as jest.Mock).mockResolvedValue([result('s1', 1000, 2000, 1), result('s2', 500, 1000, 2)]);
  await render(<ProfileScreen />);
  expect(await screen.findByText('+$15.00')).toBeTruthy();
  expect(screen.getByText('100%')).toBeTruthy(); // win rate
  expect(screen.getByText('$30.00')).toBeTruthy(); // total logged
  expect(screen.getByRole('button', { name: 'Following' })).toBeTruthy();

  expect(screen.queryByText('posts:people:u2')).toBeNull();

  // Sessions are their posts, as on the feed and Logs.
  await fireEvent.press(screen.getByRole('tab', { name: 'Sessions' }));
  expect(screen.getByText('posts:people:u2')).toBeTruthy();
  expect(screen.queryByText('100%')).toBeNull();
});

test('the bio shows under the counts, even on a private profile', async () => {
  (getProfileView as jest.Mock).mockResolvedValue({ ...base, bio: 'Plays every Friday. Never folds.' });
  await render(<ProfileScreen />);
  expect(await screen.findByText('Plays every Friday. Never folds.')).toBeTruthy();
  expect(screen.queryByRole('tab', { name: 'Sessions' })).toBeNull();
  expect(getProfileResults).not.toHaveBeenCalled();
});

test('your own profile has Edit profile instead of the follow button', async () => {
  const { router } = jest.requireMock('expo-router');
  (getProfileView as jest.Mock).mockResolvedValue({ ...base, isMe: true, access: 'full' });
  await render(<ProfileScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Edit profile' }));
  expect(router.push).toHaveBeenCalledWith('/account');
  expect(screen.queryByRole('button', { name: 'Follow' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Compare with me' })).toBeNull();
});

test('Compare with me opens the rivalry screen', async () => {
  const { router } = jest.requireMock('expo-router');
  (getProfileView as jest.Mock).mockResolvedValue(base);
  await render(<ProfileScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Compare with me' }));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/rival/[id]', params: { id: 'u2' } });
});

test('their Venmo and Zelle copy with a tap when you may see them, and the page works without', async () => {
  (getProfileView as jest.Mock).mockResolvedValue({ ...base, isFriend: true });
  (getPaymentAccounts as jest.Mock).mockResolvedValue({ venmo: 'bob-example', zelle: '5550100142' });
  const { unmount } = await render(<ProfileScreen />);
  expect(await screen.findByText('@bob-example')).toBeTruthy();
  expect(screen.getByText('(555) 010-0142')).toBeTruthy();
  const open = jest.spyOn(Linking, 'openURL');
  await fireEvent.press(screen.getByRole('button', { name: 'Copy Venmo, @bob-example' }));
  expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith('bob-example');
  expect(await screen.findByText('Copied')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Copy Zelle, (555) 010-0142' }));
  expect(Clipboard.setStringAsync).toHaveBeenLastCalledWith('5550100142');
  expect(open).not.toHaveBeenCalled();
  open.mockRestore();
  await unmount();
  (getPaymentAccounts as jest.Mock).mockRejectedValue(new Error('offline'));
  await render(<ProfileScreen />);
  expect(await screen.findByText('Bob')).toBeTruthy();
  expect(screen.queryByText('Venmo')).toBeNull();
});
