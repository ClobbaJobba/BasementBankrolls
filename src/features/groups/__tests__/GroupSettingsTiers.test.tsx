import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { GroupSettingsScreen } from '../GroupSettingsScreen';
import { ActionSheetIOS, Alert } from 'react-native';

import { getGroup, listGroupMembers, setGroupRules, setGroupTiers, setMemberRole, updateGroupSettings } from '../../../api/groups';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn() },
  // Renders the header's Save button, so tests can press it.
  Stack: { Screen: ({ options }: { options?: { headerRight?: () => unknown } }) => (options?.headerRight ? options.headerRight() : null) },
  useLocalSearchParams: () => ({ id: 'g1' }),
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../api/avatars', () => ({ pickAvatar: jest.fn(), removeGroupPicture: jest.fn(), setGroupPicture: jest.fn() }));
jest.mock('../../../ui/Avatar', () => ({ Avatar: () => null }));
jest.mock('../../../api/groups', () => ({
  getGroup: jest.fn(),
  leaveGroup: jest.fn(),
  listGroupMembers: jest.fn(),
  setGroupDescription: jest.fn(),
  setGroupRules: jest.fn().mockResolvedValue(undefined),
  setGroupTiers: jest.fn(),
  setMemberRole: jest.fn(),
  updateGroupSettings: jest.fn(),
}));

const group = {
  id: 'g1',
  name: 'Basement',
  currency: 'USD',
  description: null,
  avatar_url: null,
  session_starters: 'members',
  tiers: null,
};
const member = (role: string) => [{ userId: 'me', displayName: 'Me', username: 'me', role }];

beforeEach(() => {
  (getGroup as jest.Mock).mockResolvedValue(group);
  (setGroupTiers as jest.Mock).mockReset().mockResolvedValue(undefined);
});

test('an admin renames a tier and saves all five', async () => {
  (listGroupMembers as jest.Mock).mockResolvedValue(member('admin'));
  await render(<GroupSettingsScreen />);
  await fireEvent.changeText(await screen.findByLabelText('Top 20% name'), ' Whale ');
  await fireEvent.changeText(screen.getByLabelText('Top 20% emoji'), '🐳');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(setGroupTiers).toHaveBeenCalledWith('g1', [
      { name: 'Whale', badge: '🐳' },
      { name: 'Grinder', badge: '🔥' },
      { name: 'Regular', badge: '♠️' },
      { name: 'Underdog', badge: '🐶' },
      { name: 'Rebuilding', badge: '🧱' },
    ]),
  );
});

test('Reset to default clears the saved tiers', async () => {
  (getGroup as jest.Mock).mockResolvedValue({
    ...group,
    tiers: ['Whale', 'Shark', 'Tuna', 'Minnow', 'Bait'].map((name) => ({ name, badge: '🐟' })),
  });
  (listGroupMembers as jest.Mock).mockResolvedValue(member('owner'));
  await render(<GroupSettingsScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Reset to default' }));
  await waitFor(() => expect(setGroupTiers).toHaveBeenCalledWith('g1', null));
});

test('a member sees the tiers but cannot change them', async () => {
  (listGroupMembers as jest.Mock).mockResolvedValue(member('member'));
  await render(<GroupSettingsScreen />);
  expect(await screen.findByText('🦈 Shark')).toBeTruthy();
  expect(screen.getByText('🧱 Rebuilding')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
});

test('an admin limits who can add presets and chips, and saves', async () => {
  (listGroupMembers as jest.Mock).mockResolvedValue(member('admin'));
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => cb(1));
  await render(<GroupSettingsScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Who can add presets and chips: Any member' }));
  expect(screen.getByRole('button', { name: 'Who can add presets and chips: Owner and admins' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(updateGroupSettings).toHaveBeenCalledWith('g1', { name: 'Basement', currency: 'USD', sessionStarters: 'members', presetEditors: 'admins' }),
  );
  sheet.mockRestore();
});

test('the owner adds an admin from the members, and can remove one', async () => {
  (listGroupMembers as jest.Mock).mockResolvedValue([
    { userId: 'me', displayName: 'Me', username: 'me', role: 'owner', avatarUrl: null },
    { userId: 'ry', displayName: 'Ryan', username: 'rcxb', role: 'admin', avatarUrl: null },
    { userId: 'et', displayName: 'Ethan', username: 'ethan', role: 'member', avatarUrl: null },
  ]);
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => cb(0));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<GroupSettingsScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Add an admin' }));
  await waitFor(() => expect(setMemberRole).toHaveBeenCalledWith('g1', 'et', 'admin'));
  await fireEvent.press(screen.getByRole('button', { name: 'Remove Ryan as an admin' }));
  const buttons = alert.mock.calls.at(-1)?.[2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === 'Remove')?.onPress?.();
  await waitFor(() => expect(setMemberRole).toHaveBeenCalledWith('g1', 'ry', 'member'));
  sheet.mockRestore();
  alert.mockRestore();
});

test('an admin writes the house rules, and a member only reads them', async () => {
  (getGroup as jest.Mock).mockResolvedValue({ ...group, house_rules: 'No phones', bank_difference_note: null });
  (listGroupMembers as jest.Mock).mockResolvedValue(member('admin'));
  const { unmount } = await render(<GroupSettingsScreen />);
  await fireEvent.changeText(await screen.findByLabelText("If the bank doesn't match"), 'We split it');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(setGroupRules).toHaveBeenCalledWith('g1', { houseRules: 'No phones', bankDifferenceNote: 'We split it' }));
  await unmount();
  (listGroupMembers as jest.Mock).mockResolvedValue(member('member'));
  await render(<GroupSettingsScreen />);
  expect(await screen.findByText('No phones')).toBeTruthy();
  expect(screen.queryByLabelText('House rules')).toBeNull();
});
