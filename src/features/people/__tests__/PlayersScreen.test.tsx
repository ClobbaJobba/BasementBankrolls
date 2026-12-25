import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { playerTabs, PlayersScreen, recordLine, rowButton } from '../PlayersScreen';
import { playerMatches } from '../../../api/guests';
import { followUser, listMyPeople, listSuggestedPeople, respondFollowRequest, unfollowUser, type MyPerson } from '../../../api/people';
import { getRivals } from '../../../api/stats';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-symbols', () => ({ SymbolView: ({ fallback }: { fallback: unknown }) => fallback }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/avatars', () => ({ avatarUrl: () => null }));
jest.mock('../../../api/people', () => ({
  listMyPeople: jest.fn(),
  listSuggestedPeople: jest.fn(),
  followUser: jest.fn(),
  unfollowUser: jest.fn(),
  respondFollowRequest: jest.fn(),
}));
jest.mock('../../../api/stats', () => ({ getRivals: jest.fn(), getGuestRivals: () => Promise.resolve([]) }));

const p = (id: string, name: string, iFollow: MyPerson['iFollow'], followsMe: MyPerson['followsMe']): MyPerson => ({
  id,
  username: name.toLowerCase(),
  displayName: name,
  iFollow,
  followsMe,
});
const people = [
  p('u1', 'Ethan', 'active', 'active'),
  p('u2', 'Jess', 'active', null),
  p('u3', 'Tom', 'pending', null),
  p('u4', 'Chris', null, 'active'),
  p('u5', 'Kyle', null, 'pending'),
];
const rival = (user_id: string, sessions: number, my_net_cents: number, currency = 'USD') => ({
  user_id, display_name: '', username: '', avatar_url: null, currency, sessions, wins: 0, losses: 0, ties: 0,
  my_net_cents, their_net_cents: 0, best_margin_cents: null, worst_margin_cents: null, last_played_at: '',
});

beforeEach(() => {
  jest.clearAllMocks();
  (listMyPeople as jest.Mock).mockResolvedValue(people);
  (listSuggestedPeople as jest.Mock).mockResolvedValue([{ id: 'u9', username: 'sam', displayName: 'Sam', groupName: 'Friday', sessionsTogether: 6 }]);
  (getRivals as jest.Mock).mockResolvedValue([rival('u1', 14, 6400)]);
});

test('Friends shows people who follow each other, with your record together', async () => {
  await render(<PlayersScreen />);
  expect(await screen.findByText("14 games together · you're +$64.00")).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Friends 1' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Following 3' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Followers 2' })).toBeTruthy();
  expect(screen.queryByText('Jess')).toBeNull();
  expect(screen.queryByText(/Guest/)).toBeNull();
});

test('Following lists everyone you follow, then people from your groups to follow', async () => {
  await render(<PlayersScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Following 3' }));
  expect(screen.getByRole('button', { name: 'Following, Jess' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Requested, Tom' })).toBeTruthy();
  expect(screen.getByText('Friday · 6 games with you')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Follow Sam' }));
  await waitFor(() => expect(followUser).toHaveBeenCalledWith('u9'));
});

test('Followers pins requests at the top and offers Follow back', async () => {
  await render(<PlayersScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Followers 2' }));
  expect(screen.getByText('Follow requests · 1')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Accept Kyle' }));
  await waitFor(() => expect(respondFollowRequest).toHaveBeenCalledWith('u5', true));
  await fireEvent.press(screen.getByRole('button', { name: 'Follow back, Chris' }));
  await waitFor(() => expect(followUser).toHaveBeenCalledWith('u4'));
});

test('unfollowing a friend asks first', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<PlayersScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Friends, Ethan' }));
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  expect(alert.mock.calls[0][1]).toBe("You won't be friends any more.");
  buttons.find((b) => b.text === 'Unfollow')?.onPress?.();
  await waitFor(() => expect(unfollowUser).toHaveBeenCalledWith('u1'));
  alert.mockRestore();
});

test('search filters the open tab', async () => {
  await render(<PlayersScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Following 3' }));
  await fireEvent.changeText(screen.getByLabelText('Search people'), '@jes');
  expect(screen.getByText('Jess')).toBeTruthy();
  expect(screen.queryByText('Tom')).toBeNull();
  expect(screen.queryByText('Sam')).toBeNull();
});

test('the tabs, record line and row buttons', () => {
  const t = playerTabs(people, '');
  expect(t.friends.map((x) => x.displayName)).toEqual(['Ethan']);
  expect(t.following.map((x) => x.displayName)).toEqual(['Ethan', 'Jess', 'Tom']);
  expect(t.followers.map((x) => x.displayName)).toEqual(['Ethan', 'Chris']);
  expect(t.requests.map((x) => x.displayName)).toEqual(['Kyle']);
  expect(recordLine(undefined)).toBeNull();
  expect(recordLine([rival('u', 1, -500)])).toBe("1 game together · you're -$5.00");
  expect(recordLine([rival('u', 2, 100), rival('u', 3, 100, 'EUR')])).toBe('5 games together');
  expect(rowButton({ iFollow: null, followsMe: null }).title).toBe('Follow');
  expect(rowButton({ iFollow: null, followsMe: 'active' }).title).toBe('Follow back');
});

test('player search matches names and usernames', () => {
  expect(playerMatches({ displayName: 'Bob Smith', username: 'bobby' }, '@BOBB')).toBe(true);
  expect(playerMatches({ displayName: 'Bob Smith' }, 'smi')).toBe(true);
  expect(playerMatches({ displayName: 'Bob Smith', username: 'bobby' }, 'carol')).toBe(false);
});

test('Compare (last tab) lists the people you played with, sorts them, and opens a rivalry with the picked time frame', async () => {
  const { router } = jest.requireMock('expo-router');
  const row = (p: Record<string, unknown>) => ({
    user_id: 'bob', display_name: 'Bob', username: 'bob', avatar_url: null, currency: 'USD', sessions: 6, wins: 4, losses: 2, ties: 0,
    my_net_cents: 3000, their_net_cents: -1000, best_margin_cents: 2000, worst_margin_cents: -500, last_played_at: '2026-12-10T00:00:00Z', ...p,
  });
  (getRivals as jest.Mock).mockResolvedValue([
    row({}),
    row({ user_id: 'amy', display_name: 'Amy', sessions: 3, wins: 1, losses: 2, my_net_cents: -500, their_net_cents: 800 }),
  ]);
  await render(<PlayersScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Compare' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Last 90 days' }));
  expect(await screen.findByText('6 together')).toBeTruthy();
  expect(screen.getByText('+$30.00')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'You beat most: Bob, 4–2' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Beats you most: Amy, 1–2' })).toBeTruthy();
  expect(screen.queryByText(/Poker money/)).toBeNull();
  expect((getRivals as jest.Mock).mock.lastCall[0].from).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Sort: Most played' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Beat you' }));
  expect(screen.queryByRole('button', { name: 'Rivalry with Bob' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Rivalry with Amy' }));
  expect(router.push).toHaveBeenCalledWith({ pathname: '/rival/[id]', params: { id: 'amy', period: '90d' } });
});

test('tabs go Friends, Following, Followers, then Compare', async () => {
  await render(<PlayersScreen />);
  const names = (await screen.findAllByRole('tab')).map((t) => t.props.accessibilityLabel ?? '');
  expect(names.map((n: string) => n.split(' ')[0])).toEqual(['Friends', 'Following', 'Followers', 'Compare']);
});

test('Compare with nobody in the time frame shows one empty card', async () => {
  (getRivals as jest.Mock).mockResolvedValue([]);
  await render(<PlayersScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Compare' }));
  expect(await screen.findByText('No one to compare yet')).toBeTruthy();
});
