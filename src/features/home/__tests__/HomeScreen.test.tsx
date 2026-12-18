import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';

import { cleanInviteCode } from '../../../api/groups';
import { addGroup, clockSince, HomeScreen, peopleCount } from '../HomeScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (p: string) => mockPush(p) }, useFocusEffect: () => undefined }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
let mockLive: unknown = null;
jest.mock('../../../api/sessions', () => ({ getMyLiveSession: () => Promise.resolve(mockLive) }));
jest.mock('../../../api/stats', () => ({
  getMyResults: () =>
    Promise.resolve([
      { group_id: 'g1', is_personal: false, result_cents: 4500 },
      { group_id: 'g1', is_personal: false, result_cents: -1000 },
      { group_id: 'p', is_personal: true, result_cents: 9999 },
    ]),
}));
beforeEach(() => {
  mockLive = null;
  mockPush.mockClear();
});
jest.mock('../../../api/groups', () => ({
  ...jest.requireActual('../../../api/groups'),
  requestToJoin: jest.fn(),
  listMyGroups: () =>
    Promise.resolve([
      { id: 'g1', name: 'Friday crew', currency: 'USD', myRole: 'owner', memberNames: ['Lucas', 'Sam', 'Jo'], hasLiveSession: false },
      { id: 'g2', name: 'Sunday game', currency: 'USD', myRole: 'member', memberNames: ['Lucas', 'Ana'], hasLiveSession: true },
    ]),
}));

test("each group shows your role, its people and your net there (no title under the top bar)", async () => {
  await render(<HomeScreen />);
  expect(screen.queryByText(/^Hi,/)).toBeNull();
  expect(await screen.findByText('3 people · Lucas, Sam, Jo')).toBeTruthy();
  expect(screen.getByText('Your groups · 2')).toBeTruthy();
  expect(screen.getByText('Owner')).toBeTruthy();
  expect(await screen.findByText('+$35.00')).toBeTruthy();
  expect(screen.getByText('No finished games yet')).toBeTruthy();
});

test('a live session gets a hero card with its clock', async () => {
  mockLive = { sessionId: 's1', groupId: 'g2', groupName: 'Sunday game', startedAt: new Date(Date.now() - 3_725_000).toISOString() };
  await render(<HomeScreen />);
  expect(await screen.findByText('1:02:05')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Back to the table' }));
  expect(mockPush).toHaveBeenCalledWith('/session/s1');
});

test('the + asks whether to create or join', () => {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => cb(0));
  addGroup();
  expect(mockPush).toHaveBeenCalledWith('/group/new');
  sheet.mockRestore();
});

test('a group with a session going shows LIVE', async () => {
  await render(<HomeScreen />);
  expect(await screen.findByLabelText('Sunday game, live session now')).toBeTruthy();
  expect(screen.getByLabelText('Friday crew')).toBeTruthy();
  expect(screen.getAllByText('LIVE')).toHaveLength(1);
  expect(clockSince(new Date(0), new Date(59_000))).toBe('0:00:59');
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
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => cb(1));
  addGroup();
  sheet.mockRestore();
  const buttons = prompt.mock.calls[0][2] as { text: string; onPress?: (v: string) => void }[];
  buttons.find((b) => b.text === 'Join')?.onPress?.('k7qm3p');
  await waitFor(() => expect(alert).toHaveBeenCalledWith('Request sent', expect.stringContaining('Sunday')));
  expect(requestToJoin).toHaveBeenCalledWith('K7QM3P');
  prompt.mockRestore();
  alert.mockRestore();
});
