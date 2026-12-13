import { render, screen } from '@testing-library/react-native';

import { inviteTokenFrom } from '../../../api/groups';
import { HomeScreen, peopleCount } from '../HomeScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/sessions', () => ({ getMyLiveSession: () => Promise.resolve(null) }));
jest.mock('../../../api/groups', () => ({
  ...jest.requireActual('../../../api/groups'),
  listMyGroups: () =>
    Promise.resolve([{ id: 'g1', name: 'Friday crew', currency: 'USD', myRole: 'owner', memberNames: ['Lucas', 'Sam', 'Jo'] }]),
}));

test('shows "Your groups" with join and create at the top, and each group\'s people', async () => {
  await render(<HomeScreen />);
  expect(screen.getByText('Your groups')).toBeTruthy();
  expect(screen.queryByText(/^Hi,/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Join a group' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Create a group' })).toBeTruthy();
  expect(await screen.findByText('3 people')).toBeTruthy();
  expect(screen.getByText('Lucas, Sam, Jo')).toBeTruthy();
  expect(screen.queryByText('USD')).toBeNull();
});

test('people counts read naturally', () => {
  expect(peopleCount(1)).toBe('1 person');
  expect(peopleCount(4)).toBe('4 people');
});

test('an invite link or a bare code both work for joining', () => {
  expect(inviteTokenFrom('basementbankrolls://join/abc_123')).toBe('abc_123');
  expect(inviteTokenFrom('  abc-123 ')).toBe('abc-123');
  expect(inviteTokenFrom('not a code!')).toBeNull();
});
