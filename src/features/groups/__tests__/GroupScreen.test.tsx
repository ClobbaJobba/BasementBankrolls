import { fireEvent, render, screen } from '@testing-library/react-native';

import { GroupScreen } from '../GroupScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p) },
  Stack: { Screen: () => null },
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({ id: 'g1' }),
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../stats/LeaderboardSection', () => ({ LeaderboardSection: () => null }));
jest.mock('../../../api/groups', () => ({
  getGroup: () => Promise.resolve({ id: 'g1', name: 'Friday crew', currency: 'USD', description: 'Every other Friday.', avatar_url: null, tiers: null }),
  listGroupMembers: () => Promise.resolve([{ userId: 'me', role: 'owner' }, { userId: 'sam', role: 'member' }]),
  listJoinRequests: () => Promise.resolve([]),
}));
jest.mock('../../../api/sessions', () => ({ listGroupSessions: () => Promise.resolve([]) }));
jest.mock('../../../api/stats', () => ({
  getMyResults: () =>
    Promise.resolve([
      { session_id: 's1', group_id: 'g1', result_cents: 2500 },
      { session_id: 's2', group_id: 'g1', result_cents: -500 },
      { session_id: 's3', group_id: 'other', result_cents: 9000 },
    ]),
}));

test('the hero card shows the group, your sessions and net there, and its buttons', async () => {
  await render(<GroupScreen />);
  expect(await screen.findByText('Friday crew')).toBeTruthy();
  expect(screen.getByText('2 people · USD')).toBeTruthy();
  expect(screen.getByText('Every other Friday.')).toBeTruthy();
  expect(screen.getByText('+$20.00')).toBeTruthy();
  expect(screen.getByText('None yet')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Members' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/members');
});

test('the Sessions tab has a friendly empty card', async () => {
  await render(<GroupScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Sessions' }));
  expect(screen.getByText('No finished sessions yet')).toBeTruthy();
});
