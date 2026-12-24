import { fireEvent, render, screen } from '@testing-library/react-native';

import { ManageScreen } from '../ManageScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p) },
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({ id: 'g1' }),
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/nights', () => ({ listGameNights: () => Promise.resolve([]) }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
let mockRole = 'admin';
jest.mock('../../../api/groups', () => ({
  getGroup: () => Promise.resolve({ id: 'g1', name: 'Friday crew', invite_token: 'K7QM3P', session_starters: 'members' }),
  listGroupMembers: () => Promise.resolve([{ userId: 'me', role: mockRole }, { userId: 'sam', role: 'owner' }]),
  listJoinRequests: () => Promise.resolve([{ userId: 'mo', username: 'mo', displayName: 'Mo' }]),
}));

test('everything an admin runs the group with, each row opening its page', async () => {
  await render(<ManageScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Requests to join, Mo waiting' }));
  expect(mockPush).toHaveBeenLastCalledWith('/group/g1/invite');
  await fireEvent.press(screen.getByRole('button', { name: 'Members and guests, 2 people · 1 admin' }));
  expect(mockPush).toHaveBeenLastCalledWith('/group/g1/members');
  await fireEvent.press(screen.getByRole('button', { name: 'Game nights, Nothing scheduled' }));
  expect(mockPush).toHaveBeenLastCalledWith('/group/g1/nights');
  await fireEvent.press(screen.getByRole('button', { name: /^Presets and chips/ }));
  expect(mockPush).toHaveBeenLastCalledWith('/group/g1/presets');
  await fireEvent.press(screen.getByRole('button', { name: 'Who can start a game, Any member' }));
  expect(mockPush).toHaveBeenLastCalledWith('/group/g1/settings');
});

test('a member who gets here is told it is not for them', async () => {
  mockRole = 'member';
  await render(<ManageScreen />);
  expect(await screen.findByText('Only the owner and admins can manage this group.')).toBeTruthy();
});
