import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { saveFlip } from '../flips/api';
import { FlipForm, flipErrorText } from '../flips/FlipForm';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ router: { replace: (p: string) => mockReplace(p), back: jest.fn() } }));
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
  expect(screen.getByText('Pot $60.00. Carol is up $40.00; everyone else is down $20.00.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Log flip' }));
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
  await fireEvent.press(await screen.findByRole('button', { name: 'Log flip' }));
  expect(screen.getByText('Enter what each player put in.')).toBeTruthy();
  expect(screen.getByText('Pick at least two players.')).toBeTruthy();
  expect(screen.getByText('Pick who won.')).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
});

test('error codes become sentences', () => {
  expect(flipErrorText('not_in_group')).toMatch(/in this group/);
});
