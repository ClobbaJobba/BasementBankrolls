import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { savePersonalLog } from '../../../api/logs';
import { pickPhoto, uploadPhoto } from '../../../api/photos';
import { loadSession } from '../../../api/sessions';
import { PersonalLogScreen } from '../PersonalLogScreen';

let mockId = 'new';
const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: { replace: (p: string) => mockReplace(p), back: () => mockBack() },
  // Renders the header's Post or Save button, so tests can press it.
  Stack: { Screen: ({ options }: { options?: { headerRight?: () => unknown } }) => (options?.headerRight ? options.headerRight() : null) },
  useLocalSearchParams: () => ({ id: mockId }),
}));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../api/logs', () => ({ savePersonalLog: jest.fn().mockResolvedValue('log1') }));
jest.mock('../../../api/photos', () => ({
  MAX_PHOTOS_PER_PLAYER: 2,
  removePhotoFiles: jest.fn(),
  pickPhoto: jest.fn(),
  uploadPhoto: jest.fn().mockResolvedValue({}),
}));
jest.mock('../../../api/sessions', () => ({ loadSession: jest.fn(), deleteSession: jest.fn() }));
jest.mock('../../sessions/SessionPhotos', () => ({ SessionPhotos: () => null }));

const save = savePersonalLog as jest.Mock;
const pick = pickPhoto as jest.Mock;
const upload = uploadPhoto as jest.Mock;
beforeEach(() => {
  save.mockClear();
  pick.mockReset();
  upload.mockClear();
  mockReplace.mockClear();
  mockBack.mockClear();
});

test('a new log needs a name, a buy-in and a cash-out', async () => {
  mockId = 'new';
  await render(<PersonalLogScreen />);
  expect(screen.getByRole('button', { name: 'Post' }).props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByRole('button', { name: 'Post' }));
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Bellagio 1/2');
  await fireEvent.changeText(screen.getByLabelText('Total buy-in'), '200');
  await fireEvent.press(screen.getByRole('button', { name: 'Post' }));
  expect(save).not.toHaveBeenCalled();
});

test('posting a new log shows the result, saves it and goes back to the Logs tab', async () => {
  mockId = 'new';
  await render(<PersonalLogScreen />);
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Bellagio 1/2');
  await fireEvent.changeText(screen.getByLabelText('Total buy-in'), '200');
  await fireEvent.changeText(screen.getByLabelText('Cash-out'), '350');
  expect(screen.getByText('+$150.00')).toBeTruthy();
  expect(screen.getByText('$350.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Post' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const [id, log] = save.mock.calls[0];
  expect(id).toBeNull();
  expect(log).toMatchObject({ name: 'Bellagio 1/2', gameKind: 'poker_cash', buyInCents: 20000, cashOutCents: 35000 });
  expect(log.startedAt).toBe(log.endedAt); // no times entered
  expect(upload).not.toHaveBeenCalled();
  expect(mockBack).toHaveBeenCalled();
});

test('a $10 buy-in and $20 cash-out is +$10 and saves as $10', async () => {
  mockId = 'new';
  await render(<PersonalLogScreen />);
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Home game');
  // Typed one key at a time, like on the phone.
  await fireEvent.changeText(screen.getByLabelText('Total buy-in'), '1');
  await fireEvent.changeText(screen.getByLabelText('Total buy-in'), '10');
  await fireEvent.changeText(screen.getByLabelText('Cash-out'), '2');
  await fireEvent.changeText(screen.getByLabelText('Cash-out'), '20');
  expect(screen.getByText('+$10.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Post' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][1]).toMatchObject({ buyInCents: 1000, cashOutCents: 2000 });
});

test('photos are picked before posting and upload once the log is saved', async () => {
  mockId = 'new';
  pick.mockResolvedValueOnce({ uri: 'file:///a.jpg', contentType: 'image/jpeg' }).mockResolvedValueOnce({ uri: 'file:///b.jpg', contentType: 'image/jpeg' });
  await render(<PersonalLogScreen />);
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Home game');
  await fireEvent.changeText(screen.getByLabelText('Total buy-in'), '50');
  await fireEvent.changeText(screen.getByLabelText('Cash-out'), '0');
  await fireEvent.press(screen.getByRole('button', { name: 'Add a photo (0/2)' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Add a photo (1/2)' }));
  await waitFor(() => expect(screen.queryByRole('button', { name: /Add a photo/ })).toBeNull()); // 2 is the most
  expect(upload).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'Post' }));
  await waitFor(() => expect(upload).toHaveBeenCalledTimes(2));
  expect(upload.mock.calls.map((c) => [c[0], c[1], c[2].uri])).toEqual([
    ['log1', 'me', 'file:///a.jpg'],
    ['log1', 'me', 'file:///b.jpg'],
  ]);
  expect(mockBack).toHaveBeenCalled();
});

test('if a photo fails to upload, the posted log opens so it can be added again', async () => {
  mockId = 'new';
  pick.mockResolvedValueOnce({ uri: 'file:///a.jpg', contentType: 'image/jpeg' });
  upload.mockRejectedValueOnce(new Error('offline'));
  await render(<PersonalLogScreen />);
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Home game');
  await fireEvent.changeText(screen.getByLabelText('Total buy-in'), '50');
  await fireEvent.changeText(screen.getByLabelText('Cash-out'), '0');
  await fireEvent.press(screen.getByRole('button', { name: 'Add a photo (0/2)' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Add a photo (1/2)' }).then(() => screen.getByRole('button', { name: 'Post' })));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/log/log1'));
  expect(mockBack).not.toHaveBeenCalled();
});

test('an existing log opens filled in, and saves changes to the same log', async () => {
  mockId = 'log1';
  (loadSession as jest.Mock).mockResolvedValue({
    session: { id: 'log1', name: 'Casino', game_kind: 'flips', started_at: '2026-12-12T20:00:00Z', ended_at: '2026-12-13T01:00:00Z' },
    players: [{ id: 'p1', user_id: 'me', cash_out_cents: 5000, log: 'Rough' }],
    gameData: {},
    results: [{ player_id: 'p1', game_kind: 'flips', result_cents: -5000 }],
    isPersonal: true,
  });
  await render(<PersonalLogScreen />);
  expect(await screen.findByDisplayValue('Casino')).toBeTruthy();
  expect(screen.getByDisplayValue('100.00')).toBeTruthy();
  expect(screen.getByText('-$50.00')).toBeTruthy();
  expect(screen.getAllByText('Flips').length).toBeGreaterThan(1); // the badge and the menu
  expect(screen.getByRole('button', { name: 'Game type: Flips' })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Delete log' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][0]).toBe('log1');
  expect(save.mock.calls[0][1]).toMatchObject({ note: 'Rough', gameKind: 'flips', buyInCents: 10000, cashOutCents: 5000 });
  expect(save.mock.calls[0][1].startedAt).not.toBe(save.mock.calls[0][1].endedAt); // keeps its times
});

test('the game type menu lists every game type and the pick is saved with the log', async () => {
  mockId = 'new';
  await render(<PersonalLogScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'Game type: Poker' }));
  expect(screen.getByRole('radio', { name: 'Poker' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Flips' }));
  expect(screen.getByRole('button', { name: 'Game type: Flips' })).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Flip night');
  await fireEvent.changeText(screen.getByLabelText('Total buy-in'), '20');
  await fireEvent.changeText(screen.getByLabelText('Cash-out'), '60');
  await fireEvent.press(screen.getByRole('button', { name: 'Post' }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  expect(save.mock.calls[0][1]).toMatchObject({ gameKind: 'flips', buyInCents: 2000, cashOutCents: 6000 });
});
