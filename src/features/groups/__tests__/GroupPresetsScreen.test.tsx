import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';

import { getMyGroupRole, updateGroupSettings } from '../../../api/groups';
import { GroupPresetsScreen } from '../GroupPresetsScreen';

jest.mock('expo-router', () => ({ useLocalSearchParams: () => ({ id: 'g1' }) }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../GroupPresetsTab', () => {
  const { Text } = jest.requireActual('react-native');
  return { GroupPresetsTab: () => <Text>The list</Text> };
});
jest.mock('../../../api/groups', () => ({
  getGroup: () => Promise.resolve({ id: 'g1', name: 'Basement', currency: 'USD', session_starters: 'admins', preset_editors: 'members' }),
  getMyGroupRole: jest.fn(),
  updateGroupSettings: jest.fn(),
}));

test('sets who can add presets and chips, keeping the other settings', async () => {
  (getMyGroupRole as jest.Mock).mockResolvedValue('admin');
  (updateGroupSettings as jest.Mock).mockResolvedValue(undefined);
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, cb) => cb(1));
  await render(<GroupPresetsScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Who can add these: Any member' }));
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

test("members don't see the setting", async () => {
  (getMyGroupRole as jest.Mock).mockResolvedValue('member');
  await render(<GroupPresetsScreen />);
  expect(await screen.findByText('The list')).toBeTruthy();
  expect(screen.queryByText('Who can add these')).toBeNull();
});
