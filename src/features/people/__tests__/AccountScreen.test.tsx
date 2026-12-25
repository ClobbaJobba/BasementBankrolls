import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { AccountScreen } from '../AccountScreen';
import { listIncomingRequests, setBio } from '../../../api/people';
import { claimUsername } from '../../../api/profile';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  // Draws the header button, so Save can be pressed.
  Stack: { Screen: ({ options }: { options: { headerRight?: () => unknown } }) => options.headerRight?.() ?? null },
  useFocusEffect: () => undefined,
}));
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

test('no Totals section, and a Follow requests button when some are waiting', async () => {
  const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
  (listIncomingRequests as jest.Mock).mockResolvedValue({ follows: [{ id: 'u3', username: 'carol', displayName: 'Carol' }] });
  await render(<AccountScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Follow requests, 1' }));
  expect(router.push).toHaveBeenCalledWith('/requests');
  expect(screen.queryByText('Totals')).toBeNull();
});

test('Save in the header saves your name and bio together, keeping your username', async () => {
  const { router } = jest.requireMock('expo-router') as { router: { back: jest.Mock } };
  (listIncomingRequests as jest.Mock).mockResolvedValue({ follows: [] });
  (claimUsername as jest.Mock).mockResolvedValue({});
  await render(<AccountScreen />);
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Display name'), '  Lucky Me ');
  await fireEvent.changeText(screen.getByLabelText('Bio'), 'Never folds.');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(router.back).toHaveBeenCalled());
  expect(claimUsername).toHaveBeenCalledWith('me', 'Lucky Me');
  expect(setBio).toHaveBeenCalledWith('Never folds.');
});
