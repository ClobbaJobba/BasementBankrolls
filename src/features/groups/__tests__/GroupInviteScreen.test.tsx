import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert, Share } from 'react-native';

import { approveJoinRequest, declineJoinRequest, getGroup, listJoinRequests, resetInviteToken, updateGroupSettings } from '../../../api/groups';
import { GroupInviteScreen } from '../GroupInviteScreen';

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: 'g1' }),
  useFocusEffect: () => undefined,
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../ui/Avatar', () => ({ Avatar: () => null }));
jest.mock('../../../api/groups', () => ({
  approveJoinRequest: jest.fn(),
  declineJoinRequest: jest.fn(),
  getGroup: jest.fn(),
  listJoinRequests: jest.fn(),
  resetInviteToken: jest.fn(),
  updateGroupSettings: jest.fn(),
}));

const group = { id: 'g1', name: 'Basement', currency: 'USD', invite_token: 'K7Q2MX', session_starters: 'admins', preset_editors: 'members' };
const mo = { userId: 'u1', username: 'mo_bets', displayName: 'Mo', requestedAt: '2026-12-01T00:00:00Z' };

beforeEach(() => {
  jest.clearAllMocks();
  (getGroup as jest.Mock).mockResolvedValue(group);
  (listJoinRequests as jest.Mock).mockResolvedValue([mo]);
  for (const f of [approveJoinRequest, declineJoinRequest, resetInviteToken, updateGroupSettings]) (f as jest.Mock).mockResolvedValue(undefined);
});

test('shows the code big and shares it', async () => {
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  await render(<GroupInviteScreen />);
  expect(await screen.findByText('K7Q2MX')).toBeTruthy();
  expect(screen.getByText('Basement · you approve who joins')).toBeTruthy();
  await fireEvent.press(screen.getByText('Share invite'));
  expect(share.mock.calls[0][0]).toEqual({ message: expect.stringContaining('/join/#K7Q2MX') });
});

test('New code asks first, then resets the code', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<GroupInviteScreen />);
  await fireEvent.press(await screen.findByText('New code'));
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === 'Make new code')?.onPress?.();
  await waitFor(() => expect(resetInviteToken).toHaveBeenCalledWith('g1'));
});

test('approves and declines join requests', async () => {
  await render(<GroupInviteScreen />);
  expect(await screen.findByText('Join requests · 1')).toBeTruthy();
  expect(screen.getByText('@mo_bets')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Approve Mo' }));
  await waitFor(() => expect(approveJoinRequest).toHaveBeenCalledWith('g1', 'u1'));
  await fireEvent.press(screen.getByRole('button', { name: 'Decline Mo' }));
  await waitFor(() => expect(declineJoinRequest).toHaveBeenCalledWith('g1', 'u1'));
});

test('no requests shows an empty card', async () => {
  (listJoinRequests as jest.Mock).mockResolvedValue([]);
  await render(<GroupInviteScreen />);
  expect(await screen.findByText('No one waiting')).toBeTruthy();
});

test('sets who can add presets and chips, keeping the other settings', async () => {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => cb(1));
  await render(<GroupInviteScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Who can add presets and chips: Any member' }));
  expect(sheet).toHaveBeenCalled();
  await waitFor(() =>
    expect(updateGroupSettings).toHaveBeenCalledWith('g1', {
      name: 'Basement',
      currency: 'USD',
      sessionStarters: 'admins',
      presetEditors: 'admins',
    }),
  );
});
