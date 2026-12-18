import { fireEvent, render, screen } from '@testing-library/react-native';

import { AccountScreen } from '../AccountScreen';
import { listIncomingRequests } from '../../../api/people';
import { claimUsername } from '../../../api/profile';

jest.mock('expo-router', () => ({ router: { push: jest.fn() }, useFocusEffect: () => undefined }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-symbols', () => ({ SymbolView: ({ fallback }: { fallback: unknown }) => fallback }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({
  useAuth: () => ({ profile: { id: 'me', username: 'me', display_name: 'Me', visibility: 'private', avatar_url: null }, refreshProfile: jest.fn() }),
}));
jest.mock('../../../api/avatars', () => ({ avatarUrl: () => null, pickAvatar: jest.fn(), setAvatar: jest.fn(), removeAvatar: jest.fn() }));
jest.mock('../../../api/profile', () => ({ claimUsername: jest.fn() }));
jest.mock('../../../api/people', () => ({
  listIncomingRequests: jest.fn(),
  setBio: jest.fn(),
  BIO_MAX: 160,
}));

test('no Totals section, and a Friend requests button when some are waiting', async () => {
  const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
  (listIncomingRequests as jest.Mock).mockResolvedValue({ friends: [], follows: [{ id: 'u3', username: 'carol', displayName: 'Carol' }] });
  await render(<AccountScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Friend requests, 1' }));
  expect(router.push).toHaveBeenCalledWith('/requests');
  expect(screen.queryByText('Totals')).toBeNull();
});

test('changing your display name saves it, keeping your username', async () => {
  (listIncomingRequests as jest.Mock).mockResolvedValue({ friends: [], follows: [] });
  (claimUsername as jest.Mock).mockResolvedValue({});
  await render(<AccountScreen />);
  expect(screen.queryByRole('button', { name: 'Save name' })).toBeNull();
  await fireEvent.changeText(screen.getByLabelText('Display name'), '  Lucky Me ');
  await fireEvent.press(screen.getByRole('button', { name: 'Save name' }));
  expect(claimUsername).toHaveBeenCalledWith('me', 'Lucky Me');
});
