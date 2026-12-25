import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import type { GameNight, NightInput } from '../../../api/nights';
import { ApiError } from '../../../api/rpc';
import { EditNightScreen } from '../EditNightScreen';
import { readPlan } from '../plan';
import { gameNight } from '../testNight';

const mockPush = jest.fn();
const mockDismissTo = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p), dismissTo: (p: string) => mockDismissTo(p), back: jest.fn() },
  useLocalSearchParams: () => ({ id: 'n1' }),
  Stack: { Screen: () => null },
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
let mockNight: GameNight;
const mockUpdate = jest.fn((_id: string, _n: NightInput) => Promise.resolve());
jest.mock('../../../api/nights', () => ({
  getGameNight: () => Promise.resolve(mockNight),
  updateGameNight: (id: string, n: NightInput) => mockUpdate(id, n),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockNight = gameNight({ address: '12 Elm St', seats: 8, note: 'Bring cash', presetName: '$20 Friday', presetId: 'p1' });
});

test('changing the plan keeps the setup', async () => {
  await render(<EditNightScreen />);
  expect(await screen.findByText('$20 Friday')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'More seats' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/night/n1'));
  expect(mockUpdate.mock.calls[0][0]).toBe('n1');
  expect(mockUpdate.mock.calls[0][1]).toMatchObject({ address: '12 Elm St', seats: 9, note: 'Bring cash', presetId: 'p1', settings: mockNight.settings });
  expect(mockUpdate.mock.calls[0][1].startsAt.toISOString()).toBe(mockNight.startsAt);
});

test('a problem saving is explained', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockUpdate.mockRejectedValueOnce(new ApiError('night_closed'));
  await render(<EditNightScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(alert).toHaveBeenCalledWith("Couldn't save the changes", 'This game has already started or been called off.'));
  expect(mockDismissTo).not.toHaveBeenCalled();
  alert.mockRestore();
});

test('a new setup takes the plan and the night along', async () => {
  await render(<EditNightScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Poker' }));
  const url = new URL(mockPush.mock.calls[0][0], 'http://x');
  expect(url.pathname).toBe('/group/g1/new-session');
  expect(readPlan(url.searchParams.get('plan') ?? undefined)).toMatchObject({ nightId: 'n1', seats: 8, address: '12 Elm St' });
});
