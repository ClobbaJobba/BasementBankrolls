import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { endSession, renameSession } from '../../../api/sessions';
import { ApiError } from '../../../api/rpc';
import { EndSessionScreen } from '../EndSessionScreen';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({ router: { back: () => mockBack() }, useLocalSearchParams: () => ({ id: 's1' }) }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'u1' } }) }));
jest.mock('../SessionPhotos', () => ({ SessionPhotos: () => null }));
jest.mock('../../../api/sessions', () => ({
  ...jest.requireActual('../../../api/sessions'),
  endSession: jest.fn(),
  renameSession: jest.fn().mockResolvedValue({}),
  setMyLog: jest.fn().mockResolvedValue(undefined),
}));

const mockRefresh = jest.fn().mockResolvedValue(undefined);
let mockData: unknown;
jest.mock('../useLiveSession', () => ({ useLiveSession: () => ({ data: mockData, error: null, refresh: mockRefresh }) }));

const player = (id: string, userId: string, name: string) => ({
  id, session_id: 's1', user_id: userId, display_name: name, cash_out_cents: 2000, is_live: false, log: null, created_at: '2026-12-13T00:00:00Z',
});
function data(over: Record<string, unknown> = {}) {
  return {
    session: { id: 's1', group_id: 'g1', owner_id: 'u1', status: 'live', name: null, game_kind: 'poker_cash', settings: {}, started_at: '2026-12-13T00:00:00Z', ended_at: null, ...over },
    players: [player('p1', 'u1', 'Alice'), player('p2', 'u2', 'Bob')],
    currency: 'USD',
    bankDifferenceNote: 'The host covers it.',
  };
}

const end = endSession as jest.Mock;
let alertSpy: jest.SpyInstance;
beforeEach(() => {
  end.mockReset();
  (renameSession as jest.Mock).mockClear();
  mockBack.mockClear();
  mockData = data();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => alertSpy.mockRestore());

function pressAlertButton(text: string) {
  const buttons = alertSpy.mock.calls[alertSpy.mock.calls.length - 1][2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === text)?.onPress?.();
}

test('the host writes the headline, which names the session, and ends it', async () => {
  end.mockResolvedValue({});
  await render(<EndSessionScreen />);
  await fireEvent.changeText(screen.getByLabelText('Headline'), '  Big Friday ');
  await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
  await waitFor(() => expect(end).toHaveBeenCalledWith('s1', false));
  expect(renameSession).toHaveBeenCalledWith('s1', 'Big Friday');
  expect(mockBack).toHaveBeenCalled();
});

test('the headline starts as the session name, and is left alone if unchanged', async () => {
  mockData = data({ name: 'Friday' });
  end.mockResolvedValue({});
  await render(<EndSessionScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
  await waitFor(() => expect(end).toHaveBeenCalled());
  expect(renameSession).not.toHaveBeenCalled();
});

test('a session cannot end without a headline', async () => {
  await render(<EndSessionScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
  expect(screen.getByText('Give the post a headline first.')).toBeTruthy();
  expect(end).not.toHaveBeenCalled();
});

test("when the bank doesn't add up it says how much, shows the group's rule, and can end anyway", async () => {
  mockData = data({ name: 'Friday' });
  end.mockRejectedValueOnce(new ApiError('ledger_mismatch', 'ledger_mismatch', '-500'));
  await render(<EndSessionScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
  await waitFor(() => expect(alertSpy).toHaveBeenLastCalledWith("The bank doesn't add up", expect.stringContaining('$5.00 less than the buy-ins'), expect.anything()));
  expect(alertSpy.mock.calls[0][1]).toContain('The host covers it.');
  end.mockResolvedValueOnce({});
  pressAlertButton('End anyway');
  await waitFor(() => expect(end).toHaveBeenLastCalledWith('s1', true));
});

test('a seated host adds their own notes here too', async () => {
  await render(<EndSessionScreen />);
  expect(screen.getByLabelText('Your notes')).toBeTruthy();
});

test('only the host can end it', async () => {
  mockData = data({ owner_id: 'u2' });
  await render(<EndSessionScreen />);
  expect(screen.getByText('Only the host can end the session.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'End session' })).toBeNull();
});
