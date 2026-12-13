import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { startSession } from '../../../api/sessions';
import { NewSessionScreen, startErrorText } from '../NewSessionScreen';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ router: { replace: (p: string) => mockReplace(p) }, useLocalSearchParams: () => ({ id: 'g1' }) }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/groups', () => ({ getGroup: () => Promise.resolve({ id: 'g1', currency: 'USD' }) }));
jest.mock('../../../api/presets', () => ({
  listPresets: () =>
    Promise.resolve([
      { id: 'pr1', name: 'Friday 1/2', game_kind: 'poker_cash', settings: { variant: 'NLH', smallBlindCents: 100, bigBlindCents: 200 } },
    ]),
}));
jest.mock('../../../api/sessions', () => ({ startSession: jest.fn() }));

const start = startSession as jest.Mock;

beforeEach(() => {
  start.mockReset().mockResolvedValue({ id: 's9' });
  mockReplace.mockReset();
});

test('starting poker with no preset is the default', async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: undefined }));
  expect(mockReplace).toHaveBeenCalledWith('/session/s9');
});

test('you can pick a preset', async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'Friday 1/2' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: 'pr1' }));
});

test('flips is its own kind of session, with no poker presets', async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'Flips' }));
  expect(screen.queryByRole('radio', { name: 'Friday 1/2' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'flips', presetId: undefined }));
});

test('explains being stuck in another session', () => {
  expect(startErrorText('already_in_live_session')).toMatch(/Cash out/);
});
