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
let mockRole = 'owner';
let mockRules: string | null = null;
jest.mock('../../../api/groups', () => ({
  getGroup: () => Promise.resolve({ id: 'g1', name: 'Friday crew', currency: 'USD', description: 'Every other Friday.', avatar_url: null, tiers: null, house_rules: mockRules }),
  listGroupMembers: () => Promise.resolve([{ userId: 'me', role: mockRole }, { userId: 'sam', role: 'member' }]),
  listJoinRequests: () => Promise.resolve([{ userId: 'mo' }]),
}));
jest.mock('../../../api/sessions', () => ({ listGroupSessions: () => Promise.resolve([]) }));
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
});

test('the hero card shows the group, your sessions and net there, and its buttons', async () => {
  await render(<GroupScreen />);
  expect(await screen.findByText('Friday crew')).toBeTruthy();
  expect(screen.getByText('2 people · hosted by you')).toBeTruthy();
  expect(screen.getByText('Every other Friday.')).toBeTruthy();
  expect(screen.getByText('+$20.00')).toBeTruthy();
  expect(screen.getByText('None yet')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Members' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/members');
});

test('the Nights tab has a friendly empty card', async () => {
  await render(<GroupScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Nights' }));
  expect(screen.getByText('No finished sessions yet')).toBeTruthy();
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
  expect(sheet.mock.calls[0][0].options).toEqual(['Presets and chips', 'Group settings', 'Debts and credit', 'Cancel']);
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
