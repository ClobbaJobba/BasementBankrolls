import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { setMyLog } from '../../../api/sessions';
import { AUTOSAVE_DELAY_MS } from '../LogEditor';
import { nightSummary, WrapUpScreen } from '../WrapUpScreen';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({ router: { back: () => mockBack() }, useLocalSearchParams: () => ({ id: 's1' }) }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'u1' } }) }));
jest.mock('../../../api/sessions', () => ({
  ...jest.requireActual('../../../api/sessions'),
  setMyLog: jest.fn().mockResolvedValue(undefined),
  setMyPostTitle: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../../api/photos', () => ({
  ...jest.requireActual('../../../api/photos'),
  listSessionPhotos: jest.fn().mockResolvedValue([]),
  signPhotoUrls: jest.fn().mockResolvedValue({}),
  pickAndAddPhoto: jest.fn(),
}));

const me = (approved: boolean) => ({
  id: 'p1',
  session_id: 's1',
  user_id: 'u1',
  display_name: 'Lucas',
  cash_out_cents: 6050,
  cash_out_approved: approved,
  cash_out_at: '2026-12-13T03:25:00Z',
  is_live: false,
  post_title: null,
  log: null,
});
let mockData: unknown;
jest.mock('../useLiveSession', () => ({ useLiveSession: () => ({ data: mockData, error: null, refresh: jest.fn() }) }));

const buyIn = (id: string, cents: number) => ({ id, session_id: 's1', player_id: 'p1', amount_cents: cents, approved: true, created_at: '' });
function data(approved: boolean) {
  return {
    session: { id: 's1', owner_id: 'u9', status: 'live', game_kind: 'poker_cash', settings: {}, name: 'Friday night game', started_at: '2026-12-13T00:00:00Z', ended_at: null },
    players: [me(approved)],
    gameData: { poker_cash: { buyIns: [buyIn('b1', 2000), buyIn('b2', 2000)] } },
    currency: 'USD',
    fallbackName: 'Friday',
  };
}

beforeEach(() => {
  mockData = data(true);
});

test("the hero card shows your result and the game's numbers", async () => {
  await render(<WrapUpScreen />);
  expect(await screen.findByText('+$20.50')).toBeTruthy();
  expect(screen.getByText('Cashed out')).toBeTruthy();
  expect(screen.getByText('Friday night game · 3h 25m')).toBeTruthy();
  expect(screen.getByText('Buy in (2x)')).toBeTruthy();
  expect(screen.getByText('$40.00')).toBeTruthy();
  expect(screen.getByText('$60.50')).toBeTruthy();
});

test('says it is waiting for the host until your cash-out is approved', async () => {
  mockData = data(false);
  await render(<WrapUpScreen />);
  expect(await screen.findByText('Waiting for host')).toBeTruthy();
});

test('there is no headline: the host writes that when ending the session', async () => {
  await render(<WrapUpScreen />);
  expect(screen.queryByLabelText('Headline')).toBeNull();
  expect(screen.getByText(/The host writes the post's headline when they end the session/)).toBeTruthy();
});

test('your notes save themselves and show Saved, and Done closes the screen', async () => {
  jest.useFakeTimers();
  await render(<WrapUpScreen />);
  await fireEvent.changeText(screen.getByLabelText('Your notes'), 'Rivered twice');
  await act(async () => {
    jest.advanceTimersByTime(AUTOSAVE_DELAY_MS + 10);
  });
  expect(setMyLog).toHaveBeenCalledWith('s1', 'Rivered twice');
  expect(await screen.findByText('✓ Saved')).toBeTruthy();
  jest.useRealTimers();
  // The last Done is the screen's (a text box can show its own keyboard Done too).
  const done = screen.getAllByRole('button', { name: 'Done' });
  await fireEvent.press(done[done.length - 1]);
  expect(mockBack).toHaveBeenCalled();
});

test('photos start with an Add photo tile', async () => {
  await render(<WrapUpScreen />);
  expect(await screen.findByRole('button', { name: 'Add a photo (0/2)' })).toBeTruthy();
  expect(screen.queryByText(/The session gets one post/)).toBeNull();
});

test('nightSummary adds up the games', () => {
  const d = data(true) as unknown as Parameters<typeof nightSummary>[0];
  const r = nightSummary(d, me(true) as never, 'USD');
  expect(r.resultCents).toBe(2050);
  expect(r.rows.map((x) => x.label)).toEqual(['Buy in (2x)', 'Cash out']);
});
