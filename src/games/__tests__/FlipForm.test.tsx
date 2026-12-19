import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { saveFlip } from '../flips/api';
import { FlipForm, flipErrorText } from '../flips/FlipForm';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  router: { replace: (p: string) => mockReplace(p), back: jest.fn() },
  // Renders the header's Log button, so tests can press it.
  Stack: { Screen: ({ options }: { options?: { headerRight?: () => unknown } }) => (options?.headerRight ? options.headerRight() : null) },
}));
jest.mock('../../ui/Avatar', () => ({ Avatar: () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'u1' } }) }));
jest.mock('../../api/sessions', () => ({ loadSession: jest.fn(), deleteSession: jest.fn() }));
jest.mock('../../api/groups', () => ({
  getGroup: () => Promise.resolve({ id: 'g1', currency: 'USD' }),
  listGroupMembers: () =>
    Promise.resolve([
      { userId: 'u1', username: 'bob', displayName: 'Bob', role: 'owner' },
      { userId: 'u2', username: 'carol', displayName: 'Carol', role: 'member' },
      { userId: 'u3', username: 'dan', displayName: 'Dan', role: 'member' },
    ]),
}));
jest.mock('../flips/api', () => ({ saveFlip: jest.fn() }));

const save = saveFlip as jest.Mock;
beforeEach(() => {
  save.mockReset().mockResolvedValue('s9');
  mockReplace.mockReset();
});

test('logging a flip: price, players and winner, with the money worked out', async () => {
  await render(<FlipForm groupId="g1" sessionId={null} />);
  await fireEvent.changeText(await screen.findByLabelText('Price to join'), '20');
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Carol' }));
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Dan' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Carol' }));
  expect(screen.getByText('$60.00')).toBeTruthy();
  expect(screen.getByText('3 players · $20.00 each')).toBeTruthy();
  expect(screen.getByText('+$40.00')).toBeTruthy();
  expect(screen.getByText('-$20.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Log' }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(null, expect.objectContaining({
      groupId: 'g1',
      priceCents: 2000,
      playerUserIds: ['u1', 'u2', 'u3'],
      winnerUserId: 'u2',
    })),
  );
  expect(mockReplace).toHaveBeenCalledWith('/session/s9');
});

test('it needs a price, two players and a winner', async () => {
  await render(<FlipForm groupId="g1" sessionId={null} />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Log' }));
  await fireEvent.changeText(screen.getByLabelText('Price to join'), '20');
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Carol' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Log' })); // no winner yet
  expect(screen.getByRole('button', { name: 'Log' }).props.accessibilityState).toMatchObject({ disabled: true });
  expect(save).not.toHaveBeenCalled();
});

test('error codes become sentences', () => {
  expect(flipErrorText('not_in_group')).toMatch(/in this group/);
});
