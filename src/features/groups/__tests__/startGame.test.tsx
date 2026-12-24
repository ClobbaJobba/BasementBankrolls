import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { getLastSetup, startSession } from '../../../api/sessions';
import { primaryGameAction } from '../GroupScreen';
import { StartGameScreen, startGameOptions } from '../StartGameScreen';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/groups', () => ({ getGroup: () => Promise.resolve({ id: 'g1', currency: 'USD' }) }));
jest.mock('../../../api/sessions', () => ({
  ...jest.requireActual('../../../api/sessions'),
  getLastSetup: jest.fn().mockResolvedValue(null),
  startSession: jest.fn(),
}));
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p), replace: (p: string) => mockReplace(p), back: jest.fn() },
  useLocalSearchParams: () => ({ id: 'g1' }),
}));

test('Start a game offers each live game, then each logged game', () => {
  const options = startGameOptions();
  expect(options[0]).toMatchObject({ title: 'Poker', live: true });
  expect(options[0].route('g1')).toBe('/group/g1/start/session?game=poker_cash');
  const flip = options.find((o) => !o.live);
  expect(flip?.title).toBe('Flip');
  expect(flip?.route('g1')).toBe('/group/g1/start/log/flips');
});

test('tapping a game goes straight on to setting it up', async () => {
  await render(<StartGameScreen />);
  expect(screen.getByText('Live')).toBeTruthy();
  expect(screen.getByText('Log it')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Flip' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/start/log/flips');
});

test('the main button is Start a game unless a session is live, then Join live session', () => {
  expect(primaryGameAction([])).toEqual({ title: 'Start a game', sessionId: null });
  expect(primaryGameAction(['s2', 's1'])).toEqual({ title: 'Join live session', sessionId: 's2' });
});

test('Same as last time starts the last setup in one tap', async () => {
  const settings = { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20, defaultBuyInCents: 2000 };
  (getLastSetup as jest.Mock).mockResolvedValueOnce({ gameKind: 'poker_cash', settings, moneyMode: 'settle', presetName: 'Dime game', presetId: 'pr1' });
  (startSession as jest.Mock).mockResolvedValue({ id: 's9' });
  await render(<StartGameScreen />);
  expect(await screen.findByText('Dime game')).toBeTruthy();
  expect(screen.getByText('NLH $0.10/$0.20 · buy-in $20.00 · Settle up')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Start now' }));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/session/s9'));
  expect(startSession).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', settings, moneyMode: 'settle', presetId: 'pr1' });
});

test('Same as last time never carries credit over', async () => {
  (getLastSetup as jest.Mock).mockResolvedValueOnce({ gameKind: 'poker_cash', settings: { payments: ['cash', 'owed'] }, moneyMode: 'bank', presetName: null, presetId: null });
  (startSession as jest.Mock).mockResolvedValue({ id: 's9' });
  await render(<StartGameScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Start now' }));
  await waitFor(() => expect(startSession).toHaveBeenLastCalledWith('g1', { gameKind: 'poker_cash', settings: { payments: ['cash'] }, moneyMode: 'bank' }));
});

test('Same as last time can start it without a seat for you', async () => {
  (getLastSetup as jest.Mock).mockResolvedValueOnce({ gameKind: 'poker_cash', settings: {}, moneyMode: 'bank', presetName: 'Dime game', presetId: null });
  (startSession as jest.Mock).mockResolvedValue({ id: 's9' });
  await render(<StartGameScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Just hosting' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start now' }));
  await waitFor(() => expect(startSession).toHaveBeenLastCalledWith('g1', { gameKind: 'poker_cash', settings: {}, moneyMode: 'bank', playing: false }));
});

test("a group that hasn't played yet has no Same as last time", async () => {
  await render(<StartGameScreen />);
  await waitFor(() => expect(getLastSetup).toHaveBeenCalled());
  expect(screen.queryByText('Same as last time')).toBeNull();
});
