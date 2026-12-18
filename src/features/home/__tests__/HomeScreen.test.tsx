import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { cleanInviteCode } from '../../../api/groups';
import { HomeScreen, peopleCount } from '../HomeScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/sessions', () => ({ getMyLiveSession: () => Promise.resolve(null) }));
jest.mock('../../../api/groups', () => ({
  ...jest.requireActual('../../../api/groups'),
  requestToJoin: jest.fn(),
  listMyGroups: () =>
    Promise.resolve([
      { id: 'g1', name: 'Friday crew', currency: 'USD', myRole: 'owner', memberNames: ['Lucas', 'Sam', 'Jo'], hasLiveSession: false },
      { id: 'g2', name: 'Sunday game', currency: 'USD', myRole: 'member', memberNames: ['Lucas', 'Ana'], hasLiveSession: true },
    ]),
}));

test('shows join and create at the top (no title under the top bar), and each group\'s people', async () => {
  await render(<HomeScreen />);
  expect(screen.queryByText('Your groups')).toBeNull();
  expect(screen.queryByText(/^Hi,/)).toBeNull();
  expect(screen.getByRole('button', { name: 'Join a group' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Create a group' })).toBeTruthy();
  expect(await screen.findByText('3 people')).toBeTruthy();
  expect(screen.getByText('Lucas, Sam, Jo')).toBeTruthy();
  expect(screen.queryByText('USD')).toBeNull();
});

test('a group with a session going shows LIVE', async () => {
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Sunday game, live session now')).toBeTruthy();
  expect(screen.getByLabelText('Friday crew')).toBeTruthy();
  expect(screen.getAllByText('LIVE')).toHaveLength(1);
});

test('people counts read naturally', () => {
  expect(peopleCount(1)).toBe('1 person');
  expect(peopleCount(4)).toBe('4 people');
});

test('invite codes ignore case, spaces and dashes, and must be 6 characters', () => {
  expect(cleanInviteCode(' k7q-m3p ')).toBe('K7QM3P');
  expect(cleanInviteCode('basementbankrolls://join/abc')).toBeNull();
  expect(cleanInviteCode('ABC')).toBeNull();
});

test('joining with a code sends a request', async () => {
  const { requestToJoin } = jest.requireMock('../../../api/groups') as { requestToJoin: jest.Mock };
  requestToJoin.mockResolvedValue({ groupId: 'g2', groupName: 'Sunday', status: 'requested' });
  const prompt = jest.spyOn(Alert, 'prompt').mockImplementation(() => undefined);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<HomeScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Join a group' }));
  const buttons = prompt.mock.calls[0][2] as { text: string; onPress?: (v: string) => void }[];
  buttons.find((b) => b.text === 'Join')?.onPress?.('k7qm3p');
  await waitFor(() => expect(alert).toHaveBeenCalledWith('Request sent', expect.stringContaining('Sunday')));
  expect(requestToJoin).toHaveBeenCalledWith('K7QM3P');
  prompt.mockRestore();
  alert.mockRestore();
});
