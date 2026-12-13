import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { savePersonalLog } from '../../../api/logs';
import { loadSession } from '../../../api/sessions';
import { PersonalLogScreen } from '../PersonalLogScreen';

let mockId = 'new';
const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: { replace: (p: string) => mockReplace(p), back: () => mockBack() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: mockId }),
}));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../api/logs', () => ({ savePersonalLog: jest.fn().mockResolvedValue('log1') }));
jest.mock('../../../api/photos', () => ({ removePhotoFiles: jest.fn() }));
jest.mock('../../../api/sessions', () => ({ loadSession: jest.fn(), deleteSession: jest.fn() }));
jest.mock('../../sessions/SessionPhotos', () => ({ SessionPhotos: () => null }));

const save = savePersonalLog as jest.Mock;
beforeEach(() => save.mockClear());

test('a new log needs a name, a buy-in and a cash-out', async () => {
  mockId = 'new';
  await render(<PersonalLogScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Save log' }));
  expect(screen.getByText('Give the log a name, like "Bellagio 1/2".')).toBeTruthy();
  expect(save).not.toHaveBeenCalled();
});

test('saving a new log shows the result, then opens it for photos', async () => {
  mockId = 'new';
  await render(<PersonalLogScreen />);
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Bellagio 1/2');
  await fireEvent.changeText(screen.getByLabelText('Total buy-in'), '200');
  await fireEvent.changeText(screen.getByLabelText('Cash-out'), '350');
  expect(screen.getByText('Result +$150.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Save log' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const [id, log] = save.mock.calls[0];
  expect(id).toBeNull();
  expect(log).toMatchObject({ name: 'Bellagio 1/2', buyInCents: 20000, cashOutCents: 35000, hidden: false });
  expect(log.startedAt).toBe(log.endedAt); // no times entered
  expect(mockReplace).toHaveBeenCalledWith('/log/log1');
});

test('an existing log opens filled in, and saves changes to the same log', async () => {
  mockId = 'log1';
  (loadSession as jest.Mock).mockResolvedValue({
    session: { id: 'log1', name: 'Casino', started_at: '2026-12-12T20:00:00Z', ended_at: '2026-12-13T01:00:00Z' },
    players: [{ id: 'p1', user_id: 'me', cash_out_cents: 5000, log: 'Rough', hidden_from_profile: true }],
    gameData: { poker_cash: [{ amount_cents: 10000 }] },
    isPersonal: true,
  });
  await render(<PersonalLogScreen />);
  expect(await screen.findByDisplayValue('Casino')).toBeTruthy();
  expect(screen.getByDisplayValue('100.00')).toBeTruthy();
  expect(screen.getByText('Result -$50.00')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Delete log' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0]).toBe('log1');
  expect(save.mock.calls[0][1]).toMatchObject({ note: 'Rough', hidden: true });
  expect(save.mock.calls[0][1].startedAt).not.toBe(save.mock.calls[0][1].endedAt); // keeps its times
});
