import { fireEvent, render, screen } from '@testing-library/react-native';

import { playerEntries, PlayersScreen } from '../PlayersScreen';
import { listMyGroups } from '../../../api/groups';
import { listMyGuests, playerMatches, type Guest } from '../../../api/guests';
import { listFriends } from '../../../api/people';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-symbols', () => ({ SymbolView: ({ fallback }: { fallback: unknown }) => fallback }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({
  useAuth: () => ({ profile: { id: 'me', username: 'lucas', display_name: 'Lucas', visibility: 'private', avatar_url: null } }),
}));
jest.mock('../../../api/avatars', () => ({ avatarUrl: () => null }));
jest.mock('../../../api/people', () => ({ listFriends: jest.fn() }));
jest.mock('../../../api/groups', () => ({ listMyGroups: jest.fn() }));
jest.mock('../../../api/guests', () => ({
  ...jest.requireActual('../../../api/guests'),
  listMyGuests: jest.fn(),
}));

const bob: Guest = { id: 'g1', groupId: 'grp', groupName: 'Friday', currency: 'USD', displayName: 'Bob', sessionsPlayed: 2, resultCents: 1500 };
const friends = [
  { id: 'u2', username: 'cheese', displayName: 'cheese' },
  { id: 'u4', username: 'pop', displayName: 'Pop' },
];

beforeEach(() => {
  (listFriends as jest.Mock).mockResolvedValue(friends);
  (listMyGuests as jest.Mock).mockResolvedValue([bob]);
  (listMyGroups as jest.Mock).mockResolvedValue([{ id: 'grp', name: 'Friday' }]);
});

test('All lists you first, then friends and guests by name, with a count', async () => {
  await render(<PlayersScreen />);
  expect(await screen.findByLabelText('4 players')).toBeTruthy();
  expect(screen.getByText('You')).toBeTruthy();
  expect(screen.getByText('Guest · Friday')).toBeTruthy();
  expect(screen.getByText('@cheese')).toBeTruthy();
});

test('the Guests tab shows only guests, and opens a guest', async () => {
  const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
  await render(<PlayersScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Guests' }));
  expect(screen.queryByText('@cheese')).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Open Bob' }));
  expect(router.push).toHaveBeenCalledWith('/guest/g1');
});

test('search filters by name or @username, and your row opens your account', async () => {
  const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
  await render(<PlayersScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Your account' }));
  expect(router.push).toHaveBeenCalledWith('/account');
  await fireEvent.changeText(screen.getByLabelText('Search players'), '@pop');
  expect(screen.getByText('Pop')).toBeTruthy();
  expect(screen.queryByText('Bob')).toBeNull();
});

test('playerEntries orders and filters', () => {
  const me = { id: 'me', display_name: 'Lucas', username: 'lucas', avatar_url: null };
  expect(playerEntries(me, friends, [bob], 'all', '').map((r) => r.displayName)).toEqual(['Lucas', 'Bob', 'cheese', 'Pop']);
  expect(playerEntries(me, friends, [bob], 'friends', '').map((r) => r.displayName)).toEqual(['cheese', 'Pop']);
  expect(playerEntries(me, friends, [bob], 'guests', 'b').map((r) => r.displayName)).toEqual(['Bob']);
});

test('player search matches names and usernames', () => {
  expect(playerMatches({ displayName: 'Bob Smith', username: 'bobby' }, '@BOBB')).toBe(true);
  expect(playerMatches({ displayName: 'Bob Smith' }, 'smi')).toBe(true);
  expect(playerMatches({ displayName: 'Bob Smith', username: 'bobby' }, 'carol')).toBe(false);
});
