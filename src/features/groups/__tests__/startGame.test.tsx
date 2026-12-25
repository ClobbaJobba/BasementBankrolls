import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { getLastSetup, startSession } from '../../../api/sessions';
import { readPlan } from '../../nights/plan';
import { gameNight } from '../../nights/testNight';
import { primaryGameAction } from '../GroupScreen';
import { StartGameScreen, startGameOptions } from '../StartGameScreen';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/groups', () => ({ getGroup: () => Promise.resolve({ id: 'g1', currency: 'USD' }) }));
jest.mock('../../../api/sessions', () => ({
  ...jest.requireActual('../../../api/sessions'),
  getLastSetup: jest.fn().mockResolvedValue(null),
  startSession: jest.fn(),
}));
let mockNights: unknown[] = [];
const mockStartNight = jest.fn((..._args: unknown[]) => Promise.resolve({ id: 's7' }));
jest.mock('../../../api/nights', () => ({
  listGameNights: () => Promise.resolve(mockNights),
  startGameNight: (id: string) => mockStartNight(id),
  scheduleGame: (group: string, night: unknown) => mockSchedule(group, night),
  answerGameNight: (id: string, answer: string) => mockAnswer(id, answer),
}));
jest.mock('@react-native-community/datetimepicker', () => () => null);
const mockSchedule = jest.fn((_group: string, _night: unknown) => Promise.resolve('n9'));
const mockAnswer = jest.fn((_id: string, _answer: string) => Promise.resolve());
const mockPush = jest.fn();
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p), replace: (p: string) => mockReplace(p), back: jest.fn() },
  useLocalSearchParams: () => ({ id: 'g1' }),
  Stack: { Screen: () => null },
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
  expect(await screen.findByText('Live')).toBeTruthy();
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

describe('with a game scheduled today', () => {
  const today = new Date();
  today.setHours(23, 0, 0, 0);
  beforeEach(() => {
    jest.useFakeTimers({ now: new Date(today.getTime() - 3 * 3_600_000), doNotFake: ['setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask', 'nextTick'] });
    mockNights = [gameNight({ startsAt: today.toISOString(), inCount: 5, canManage: true })];
  });
  afterEach(() => {
    mockNights = [];
    jest.useRealTimers();
  });

  test('Now offers to start that one', async () => {
    await render(<StartGameScreen />);
    expect(await screen.findByText('You have a game tonight')).toBeTruthy();
    expect(screen.getByText(/set for 11:00 PM with 5 people in/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Poker' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: "Start tonight's game" }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/session/s7'));
    expect(mockStartNight).toHaveBeenCalledWith('n1');
  });

  test('a separate game is still one tap away', async () => {
    await render(<StartGameScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Start a separate game' }));
    expect(screen.getByRole('button', { name: 'Poker' })).toBeTruthy();
  });

  test("someone who can't start it is sent to it instead", async () => {
    mockNights = [gameNight({ startsAt: today.toISOString(), canManage: false })];
    await render(<StartGameScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'See that game' }));
    expect(mockReplace).toHaveBeenCalledWith('/night/n1');
  });
});

describe('Later', () => {
  const settings = { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 };
  beforeEach(() => {
    mockPush.mockClear();
    mockReplace.mockClear();
    mockSchedule.mockClear();
    mockAnswer.mockClear();
  });

  async function openLater() {
    await render(<StartGameScreen />);
    await fireEvent.press(await screen.findByRole('tab', { name: 'Later' }));
  }

  test('has when and where, then the same choices as Now', async () => {
    (getLastSetup as jest.Mock).mockResolvedValue({ gameKind: 'poker_cash', settings, moneyMode: 'settle', presetName: 'Dime game', presetId: 'pr1' });
    await openLater();
    expect(await screen.findByText('Same as last time')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Place'), 'My place');
    await fireEvent.press(screen.getByRole('button', { name: 'More seats' }));
    await fireEvent.press(screen.getByRole('button', { name: 'More seats' }));
    expect(screen.getByLabelText('Seats: 7')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Schedule it' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/night/n9'));
    expect(mockSchedule).toHaveBeenCalledWith('g1', expect.objectContaining({ place: 'My place', seats: 7, gameKind: 'poker_cash', settings, moneyMode: 'settle', presetId: 'pr1' }));
    expect(mockAnswer).not.toHaveBeenCalled();
    (getLastSetup as jest.Mock).mockResolvedValue(null);
  });

  test("just hosting doesn't take a seat", async () => {
    (getLastSetup as jest.Mock).mockResolvedValue({ gameKind: 'poker_cash', settings, moneyMode: 'bank', presetName: null, presetId: null });
    await openLater();
    await fireEvent.press(await screen.findByRole('tab', { name: 'Just hosting' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Schedule it' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/night/n9'));
    expect(mockAnswer).toHaveBeenCalledWith('n9', 'out');
    (getLastSetup as jest.Mock).mockResolvedValue(null);
  });

  test('a game goes on to its setup with the plan, and games you only log are left out', async () => {
    await openLater();
    expect(screen.queryByRole('button', { name: 'Flip' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'More seats' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Poker' }));
    const url = new URL(mockPush.mock.calls[0][0], 'http://x');
    expect(url.pathname).toBe('/group/g1/start/session');
    expect(readPlan(url.searchParams.get('plan') ?? undefined)?.seats).toBe(6);
  });
});
