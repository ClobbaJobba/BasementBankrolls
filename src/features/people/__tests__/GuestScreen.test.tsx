import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';

import { mergeGuest } from '../../../api/guests';
import { GuestScreen, guestBoard, mergeErrorMessage } from '../GuestScreen';

const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: unknown) => mockPush(p), replace: (p: unknown) => mockReplace(p) },
  // Draws the header button, so the ••• menu can be pressed.
  Stack: { Screen: ({ options }: { options: { headerRight?: () => unknown } }) => options.headerRight?.() ?? null },
  useLocalSearchParams: () => ({ id: 'gd' }),
}));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
let mockRole = 'admin';
jest.mock('../../../api/groups', () => ({
  getMyGroupRole: () => Promise.resolve(mockRole),
  listGroupMembers: () => Promise.resolve([{ userId: 'u2', role: 'member', joinedAt: '', username: 'davek', displayName: 'Dave Kim', avatarUrl: null }]),
}));
jest.mock('../../../api/guests', () => ({
  listMyGuests: () =>
    Promise.resolve([{ id: 'gd', groupId: 'g1', groupName: 'Friday Crew', currency: 'USD', displayName: 'Dave', sessionsPlayed: 3, resultCents: -5850 }]),
  listGuestSessions: () =>
    Promise.resolve([
      { sessionId: 's3', title: 'Friday night', endedAt: '2026-12-12T06:00:00Z', resultCents: -4000 },
      { sessionId: 's2', title: 'Holiday game', endedAt: '2026-12-05T06:00:00Z', resultCents: 4200 },
      { sessionId: 's1', title: 'Friday night', endedAt: '2026-11-28T06:00:00Z', resultCents: -6050 },
    ]),
  mergeGuest: jest.fn().mockResolvedValue(3),
}));

beforeEach(() => {
  mockRole = 'admin';
  mockPush.mockReset();
  mockReplace.mockReset();
});

test('merge errors say what to do', () => {
  expect(mergeErrorMessage('both_in_session', 'Dec 12', 'Bob', 'Dave')).toBe(
    "Bob and Dave both played Dec 12, so they can't be the same person.",
  );
  expect(mergeErrorMessage('guest_in_live_session', undefined, 'Bob', 'Dave')).toMatch(/live session/);
  expect(mergeErrorMessage('not_member', undefined, 'Bob', 'Dave')).toBe('Dave needs to join the group first.');
});

test('the scoreboard has sessions, best and worst night, and last played', () => {
  const money = (c: number) => String(c);
  const rows = guestBoard(
    [
      { sessionId: 'b', title: 'B', endedAt: '2026-12-12T06:00:00Z', resultCents: -10 },
      { sessionId: 'a', title: 'A', endedAt: '2026-12-01T06:00:00Z', resultCents: 30 },
    ],
    money,
  );
  expect(rows.map((r) => r.label)).toEqual(['Sessions', 'Best night', 'Worst night', 'Last played']);
  expect(rows[1]).toMatchObject({ value: '30', tone: 'win' });
  expect(rows[2]).toMatchObject({ value: '-10', tone: 'loss' });
  // Results a discreet group keeps from you leave out the best and worst.
  expect(guestBoard([{ sessionId: 'a', title: 'A', endedAt: '2026-12-01T06:00:00Z', resultCents: null }], money).map((r) => r.label)).toEqual(['Sessions', 'Last played']);
  expect(guestBoard([], money).map((r) => r.label)).toEqual(['Sessions']);
});

test("shows the guest's net, scoreboard and sessions, and compares with them", async () => {
  await render(<GuestScreen />);
  expect(await screen.findByText('-$58.50')).toBeTruthy();
  expect(screen.getByText('Friday Crew · no account yet')).toBeTruthy();
  expect(await screen.findAllByText('+$42.00')).toHaveLength(2);
  expect(screen.getByText('Holiday game')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Compare with me' }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/rival/[id]', params: { id: 'gd', guest: '1' } });
  // The same rows as You > Sessions, by month.
  expect(screen.getByText('+$2.00 · 2 games')).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Holiday game, .*\+\$42\.00$/ })).toBeTruthy();
});

test('an admin merges the guest from the ••• menu, picking an account and confirming', async () => {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => cb(0));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<GuestScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Guest options' }));
  expect(await screen.findByText('Merge Dave into…')).toBeTruthy();
  await fireEvent.press(await screen.findByRole('button', { name: 'Merge into Dave Kim' }));
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => Promise<void> }[];
  await buttons.find((b) => b.text === 'Merge')?.onPress?.();
  expect(mergeGuest).toHaveBeenCalledWith('gd', 'u2');
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/user/u2'));
  sheet.mockRestore();
  alert.mockRestore();
});

test('a plain member has no merge menu', async () => {
  mockRole = 'member';
  await render(<GuestScreen />);
  await screen.findByText('-$58.50');
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Guest options' })).toBeNull());
});
