import { fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { SideMenu } from '../SideMenu';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-symbols', () => ({ SymbolView: ({ fallback }: { fallback: unknown }) => fallback }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/avatars', () => ({ avatarUrl: () => null }));
jest.mock('../../../lib/auth', () => ({
  useAuth: () => ({ profile: { id: 'me', username: 'me', display_name: 'Lucas', avatar_url: null }, signOut: jest.fn() }),
}));

const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };

beforeEach(() => router.push.mockClear());

test('View profile opens your profile and closes the menu', async () => {
  const onClose = jest.fn();
  await render(<SideMenu open onClose={onClose} requestCount={0} />);
  expect(screen.getByText('Lucas')).toBeTruthy();
  await fireEvent.press(screen.getByRole('link', { name: 'View profile' }));
  expect(onClose).toHaveBeenCalled();
  expect(router.push).toHaveBeenCalledWith('/user/me');
});

test('menu items open their screens, with the request count on Requests', async () => {
  await render(<SideMenu open onClose={jest.fn()} requestCount={3} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Requests, 3 waiting' }));
  expect(router.push).toHaveBeenLastCalledWith('/requests');
  await fireEvent.press(screen.getByRole('button', { name: 'Settings' }));
  expect(router.push).toHaveBeenLastCalledWith('/settings');
  await fireEvent.press(screen.getByRole('button', { name: 'Game Presets' }));
  expect(router.push).toHaveBeenLastCalledWith('/presets');
  await fireEvent.press(screen.getByRole('button', { name: 'Chip Denominations' }));
  expect(router.push).toHaveBeenLastCalledWith('/chip-tool');
});

test('Privacy policy opens the hosted policy', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<SideMenu open onClose={jest.fn()} requestCount={0} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Privacy policy' }));
  expect(open).toHaveBeenCalledWith(expect.stringContaining('privacy'));
});
