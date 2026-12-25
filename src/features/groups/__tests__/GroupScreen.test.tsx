import { gameNight } from '../../nights/testNight';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';

import { GroupScreen } from '../GroupScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p) },
  // Draws the header button, so Manage and ••• can be pressed.
  Stack: { Screen: ({ options }: { options: { headerRight?: () => unknown } }) => options.headerRight?.() ?? null },
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({ id: 'g1' }),
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../stats/LeaderboardSection', () => ({ LeaderboardSection: () => null }));
jest.mock('../GroupNightPosts', () => ({ GroupNightPosts: () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../api/feed', () => ({ getFeed: () => Promise.resolve([]) }));
let mockPage: Record<string, unknown> = {};
const mockFollow = jest.fn(() => Promise.resolve());
const mockSeen = jest.fn(() => Promise.resolve());
const mockOnProfile = jest.fn(() => Promise.resolve());
let mockBoard: unknown = null;
let mockMoments: unknown[] = [];
jest.mock('../../../api/groupPage', () => ({
  getGroupPage: () => (mockPage.closed ? Promise.reject(new (jest.requireActual('../../../api/rpc').ApiError)('not_found')) : Promise.resolve({ ...mockPage })),
  listSeasons: () => Promise.resolve(mockSeasons),
  getGroupBoard: () => Promise.resolve(mockBoard),
  getGroupMoments: () => Promise.resolve(mockMoments),
  followGroup: (...a: unknown[]) => mockFollow(...(a as [])),
  askToJoin: () => Promise.resolve(),
  publicGroupSeen: (...a: unknown[]) => mockSeen(...(a as [])),
  setGroupOnProfile: (...a: unknown[]) => mockOnProfile(...(a as [])),
}));
let mockSeasons: unknown[] = [];
const player = (id: string, place: number, cents: number) => ({ who: id, userId: id, name: id, username: id, avatar: null, nights: 5, place, cents, results: { poker_cash: cents }, move: null });
let mockRole = 'owner';
let mockRules: string | null = null;
jest.mock('../../../api/groups', () => ({
  getGroup: () => Promise.resolve({ id: 'g1', name: 'Friday crew', currency: 'USD', description: 'Every other Friday.', avatar_url: null, tiers: null, house_rules: mockRules }),
  listGroupMembers: () => Promise.resolve([{ userId: 'me', role: mockRole }, { userId: 'sam', role: 'member' }]),
  listJoinRequests: () => Promise.resolve([{ userId: 'mo' }]),
}));
jest.mock('../../../api/sessions', () => ({ listGroupSessions: () => Promise.resolve([]), sessionsIHosted: () => Promise.resolve([]) }));
let mockNights: unknown[] = [];
jest.mock('../../../api/nights', () => ({ listGameNights: () => Promise.resolve(mockNights) }));
jest.mock('../../../api/stats', () => ({
  getMyResults: () =>
    Promise.resolve([
      { session_id: 's1', group_id: 'g1', result_cents: 2500 },
      { session_id: 's2', group_id: 'g1', result_cents: -500 },
      { session_id: 's3', group_id: 'other', result_cents: 9000 },
    ]),
}));

beforeEach(() => {
  mockRole = 'owner';
  mockRules = null;
  mockSeasons = [];
  mockMoments = [];
  mockBoard = { topOnly: false, nights: 0, firstNight: null, players: 0, rows: [], hidden: [] };
  mockPage = {
    id: 'g1',
    name: 'Friday crew',
    avatar: null,
    description: 'Every other Friday.',
    currency: 'USD',
    visibility: 'private',
    isMember: true,
    host: 'Sam',
    hostId: 'sam',
    followers: 86,
    players: 14,
    nights: 41,
    following: false,
    asked: false,
    canAsk: true,
    tellPublic: false,
    onProfile: true,
  };
  jest.clearAllMocks();
});

test('the hero card shows the group and its buttons', async () => {
  await render(<GroupScreen />);
  expect(await screen.findByText('Friday crew')).toBeTruthy();
  expect(screen.getByText('🔒 Private group · 2 players')).toBeTruthy();
  expect(screen.getByText('Every other Friday.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Start a game' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Members' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/members');
});

test('the Nights tab has a friendly empty card', async () => {
  await render(<GroupScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Nights' }));
  expect(await screen.findByText('No finished sessions yet')).toBeTruthy();
});

test('an owner gets Manage, with how many people are waiting to join', async () => {
  await render(<GroupScreen />);
  expect(screen.queryByRole('button', { name: 'Group options' })).toBeNull();
  await fireEvent.press(await screen.findByRole('button', { name: 'Manage group, 1 waiting' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/manage');
});

test('a member gets no Manage, just a menu with the presets and settings', async () => {
  mockRole = 'member';
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => cb(0));
  await render(<GroupScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Group options' }));
  expect(screen.queryByRole('button', { name: /Manage group/ })).toBeNull();
  expect(sheet.mock.calls[0][0].options).toEqual(['Presets and chips', 'Group settings', 'Debts and credit', 'Privacy', 'Cancel']);
  expect(mockPush).toHaveBeenCalledWith('/group/g1/presets');
  sheet.mockRestore();
});

test('Rules shows the house rules, or offers to add them if you run the group', async () => {
  const first = await render(<GroupScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Rules' }));
  expect(screen.getByRole('button', { name: 'Add house rules' })).toBeTruthy();
  await first.unmount();
  mockRules = 'No rebuys after midnight.';
  await render(<GroupScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Rules' }));
  expect(screen.getByText('No rebuys after midnight.')).toBeTruthy();
});

test('a scheduled night shows in the hero and at the top of Nights', async () => {
  mockNights = [gameNight({ seats: 6, inCount: 7 })];
  await render(<GroupScreen />);
  expect(await screen.findByText('Next night')).toBeTruthy();
  expect(screen.getByText('Fri Jan 1 · 6 of 6 in')).toBeTruthy();
  await fireEvent.press(screen.getByRole('tab', { name: 'Nights' }));
  await fireEvent.press(screen.getByRole('button', { name: /^Friday crew, Fri Jan 1, 8:00 PM/ }));
  expect(mockPush).toHaveBeenCalledWith('/night/n1');
  mockNights = [];
});

test('your season comes first: place, result and how far behind', async () => {
  const day = 24 * 3600 * 1000;
  mockSeasons = [{ id: 's', name: 'Winter', startsAt: new Date(Date.now() - 36 * day).toISOString(), endsAt: new Date(Date.now() + 9 * day).toISOString() }];
  mockBoard = { topOnly: false, nights: 6, firstNight: null, players: 3, rows: [player('ryan', 1, 18400), player('jess', 2, 9650), player('me', 3, 4100)], hidden: [] };
  mockMoments = [
    {
      kind: 'rivalry',
      inSpan: true,
      nights: 3,
      lastAt: '2026-12-20T20:00:00Z',
      a: { userId: 'ryan', name: 'Ryan', username: 'ryan', avatar: null, wins: 3 },
      b: { userId: 'manav', name: 'Manav', username: 'manav', avatar: null, wins: 0 },
      results: [{ at: '2026-12-20T20:00:00Z', winner: 'ryan' }],
    },
  ];
  await render(<GroupScreen />);
  expect(await screen.findByText('3rd')).toBeTruthy();
  expect(screen.getByText('of 3 players')).toBeTruthy();
  expect(screen.getByText('$55.50')).toBeTruthy();
  expect(screen.getByText('behind jess')).toBeTruthy();
  expect(screen.getByText(/^Winter · week 6/)).toBeTruthy();
  expect(screen.getByText('Recent rivalry')).toBeTruthy();
  expect(screen.getByText('3 – 0')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Your history here' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/history?user=me');
});

test('members are told once that the group is public, and can hide their stats', async () => {
  mockPage = { ...mockPage, visibility: 'public', tellPublic: true };
  await render(<GroupScreen />);
  expect(await screen.findByText('Friday crew is public now')).toBeTruthy();
  expect(screen.getByText('Public group · 2 players · 86 followers')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Hide my stats' }));
  expect(mockOnProfile).toHaveBeenCalledWith('g1', false);
  expect(mockSeen).toHaveBeenCalledWith('g1');
});

test('someone outside a public group gets Follow and Ask to join, and no rules, games or members', async () => {
  mockPage = { ...mockPage, visibility: 'public', isMember: false };
  await render(<GroupScreen />);
  expect(await screen.findByText('86')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Ask to join' })).toBeTruthy();
  expect(screen.queryByRole('tab', { name: 'Rules' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Start a game' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Follow' }));
  expect(mockFollow).toHaveBeenCalledWith('g1', true);
});

test('with asking turned off the page says join by code only, and you can still follow', async () => {
  mockPage = { ...mockPage, visibility: 'public', isMember: false, canAsk: false };
  await render(<GroupScreen />);
  expect(await screen.findByText(/Join by code only/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ask to join' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Follow' })).toBeTruthy();
});

test("a group that isn't yours and isn't public stays closed", async () => {
  mockPage = { closed: true };
  await render(<GroupScreen />);
  expect(await screen.findByText('This group is only open to its members.')).toBeTruthy();
});
