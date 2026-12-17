import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { GroupSettingsScreen } from '../GroupSettingsScreen';
import { getGroup, listGroupMembers, setGroupTiers } from '../../../api/groups';

jest.mock('expo-router', () => ({
  router: { replace: jest.fn(), push: jest.fn() },
  Stack: { Screen: () => null },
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
  await fireEvent.press(screen.getByRole('button', { name: 'Save tiers' }));
  await waitFor(() =>
    expect(setGroupTiers).toHaveBeenCalledWith('g1', [
      { name: 'Whale', badge: '🐳' },
      { name: 'Grinder', badge: '🔥' },
      { name: 'Regular', badge: '♠️' },
      { name: 'Fish', badge: '🐟' },
      { name: 'ATM', badge: '💵' },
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
  expect(screen.getByText('💵 ATM')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Save tiers' })).toBeNull();
});
