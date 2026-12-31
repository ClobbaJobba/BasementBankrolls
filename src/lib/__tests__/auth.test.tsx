import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { AuthProvider, useAuth } from '../auth';

const session = { user: { id: 'me' } };
const mockGetProfile = jest.fn();
const mockOrder: string[] = [];
let mockOnChange: (event: string, s: unknown) => void;
jest.mock('../../api/profile', () => ({ getMyProfile: () => mockGetProfile() }));
jest.mock('../push', () => ({ forgetPush: () => { mockOrder.push('forget'); return Promise.resolve(); } }));
jest.mock('../supabase', () => ({
  supabase: {
    auth: {
      getSession: () => Promise.resolve({ data: { session: { user: { id: 'me' } } } }),
      onAuthStateChange: (f: typeof mockOnChange) => {
        mockOnChange = f;
        return { data: { subscription: { unsubscribe: jest.fn() } } };
      },
      signOut: () => { mockOrder.push('signOut'); return Promise.resolve(); },
    },
  },
}));

function Show() {
  const auth = useAuth();
  return (
    <>
      <Text>{`${auth.loading ? 'loading' : auth.profileState} ${auth.profile?.username ?? 'none'}`}</Text>
      <Text onPress={() => void auth.refreshProfile()}>Try again</Text>
      <Text onPress={() => void auth.signOut()}>Sign out</Text>
    </>
  );
}
const app = () => render(<AuthProvider><Show /></AuthProvider>);

test('losing signal keeps your profile', async () => {
  mockGetProfile.mockResolvedValue({ username: 'alice' });
  await app();
  expect(await screen.findByText('loaded alice')).toBeTruthy();
  mockGetProfile.mockRejectedValue(new Error('offline'));
  await act(async () => {
    mockOnChange('TOKEN_REFRESHED', session);
    await new Promise((r) => setTimeout(r, 5));
  });
  expect(screen.getByText('loaded alice')).toBeTruthy();
});

test('opening without signal is a failure, not a missing username, and can be tried again', async () => {
  mockGetProfile.mockRejectedValue(new Error('offline'));
  await app();
  expect(await screen.findByText('failed none')).toBeTruthy();
  mockGetProfile.mockResolvedValue({ username: 'alice' });
  await fireEvent.press(screen.getByText('Try again'));
  expect(await screen.findByText('loaded alice')).toBeTruthy();
});

test('someone new has no username yet', async () => {
  mockGetProfile.mockResolvedValue(null);
  await app();
  expect(await screen.findByText('loaded none')).toBeTruthy();
});

test('signing out forgets the phone first, while it still can', async () => {
  mockGetProfile.mockResolvedValue({ username: 'alice' });
  await app();
  await fireEvent.press(screen.getByText('Sign out'));
  await act(async () => undefined);
  expect(mockOrder).toEqual(['forget', 'signOut']);
});
