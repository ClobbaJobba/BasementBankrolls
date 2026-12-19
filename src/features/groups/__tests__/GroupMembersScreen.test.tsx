import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { GroupMembersScreen, memberRecords } from '../GroupMembersScreen';
import { promptGuestName } from '../../people/addGuestFlow';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p) },
  // The header's gold + renders in place, so tests can press it.
  Stack: { Screen: ({ options }: { options?: { headerRight?: () => React.ReactNode } }) => options?.headerRight?.() ?? null },
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({ id: 'g1' }),
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../api/account', () => ({ listBlockedIds: () => Promise.resolve([]) }));
jest.mock('../../../api/groups', () => ({
  getGroup: () => Promise.resolve({ id: 'g1', name: 'Friday crew', currency: 'USD' }),
  listGroupMembers: () =>
    Promise.resolve([
      { userId: 'sam', role: 'owner', username: 'sam', displayName: 'Sam', avatarUrl: null },
      { userId: 'me', role: 'admin', username: 'lucas', displayName: 'Lucas', avatarUrl: null },
      { userId: 'ed', role: 'member', username: 'ed', displayName: 'Ed', avatarUrl: null },
    ]),
}));
const mockGuests = jest.fn();
jest.mock('../../../api/guests', () => ({ listMyGuests: () => mockGuests() }));
jest.mock('../../../api/stats', () => ({
  getGroupLeaderboard: () =>
    Promise.resolve([
      { user_id: 'sam', display_name: 'Sam', sessions_played: 3, game_kind: 'a', result_cents: -1000 },
      { user_id: 'sam', display_name: 'Sam', sessions_played: 1, game_kind: 'b', result_cents: 400 },
      { user_id: 'me', display_name: 'Lucas', sessions_played: 2, game_kind: 'a', result_cents: 4125 },
      { user_id: null, display_name: 'Dave', sessions_played: 6, game_kind: 'a', result_cents: -4000 },
    ]),
}));
jest.mock('../../people/addGuestFlow', () => ({ promptGuestName: jest.fn() }));

const DAVE = { id: 'gu1', groupId: 'g1', groupName: 'Friday crew', currency: 'USD', displayName: 'Dave K.', sessionsPlayed: 6, resultCents: -4000 };

beforeEach(() => {
  mockPush.mockReset();
  mockGuests.mockReset().mockResolvedValue([DAVE, { ...DAVE, id: 'gu9', groupId: 'other', displayName: 'Elsewhere' }]);
});

test('memberRecords adds up each member over game types and skips guests', () => {
  const r = memberRecords([
    { user_id: 'a', display_name: 'A', sessions_played: 3, game_kind: 'x', result_cents: -1000 },
    { user_id: 'a', display_name: 'A', sessions_played: 1, game_kind: 'y', result_cents: 400 },
    { user_id: null, display_name: 'G', sessions_played: 6, game_kind: 'x', result_cents: 9 },
  ]);
  expect([...r.entries()]).toEqual([['a', { sessions: 4, netCents: -600 }]]);
});

test('Members lists people with accounts, with role badges and their net in the group', async () => {
  await render(<GroupMembersScreen />);
  expect(await screen.findByText('Sam')).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Members 3' })).toBeTruthy();
  expect(screen.getByRole('tab', { name: 'Guests 1' })).toBeTruthy();
  expect(screen.getByText('Owner')).toBeTruthy();
  expect(screen.getByText('Admin')).toBeTruthy();
  expect(screen.getByText('-$6.00')).toBeTruthy();
  expect(screen.getByText('4 sessions')).toBeTruthy();
  expect(screen.getByText('+$41.25')).toBeTruthy();
  expect(screen.getByText('@lucas · you')).toBeTruthy();
  expect(screen.getByText('No sessions yet')).toBeTruthy();
  expect(screen.queryByText('Dave K.')).toBeNull();
});

test("Guests lists this group's guests, and a guest opens their page", async () => {
  await render(<GroupMembersScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Guests 1' }));
  expect(screen.getByText('Dave K.')).toBeTruthy();
  expect(screen.queryByText('Elsewhere')).toBeNull();
  expect(screen.getByText('-$40.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Open Dave K.' }));
  expect(mockPush).toHaveBeenCalledWith('/guest/gu1');
});

test('the gold + adds a guest and switches to Guests', async () => {
  mockGuests.mockResolvedValue([]);
  (promptGuestName as jest.Mock).mockResolvedValue('gu2');
  await render(<GroupMembersScreen />);
  expect(await screen.findByText('Sam')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Add a guest' }));
  await waitFor(() => expect(promptGuestName).toHaveBeenCalledWith('g1', 'Friday crew'));
  expect(await screen.findByText('No guests yet')).toBeTruthy();
});
