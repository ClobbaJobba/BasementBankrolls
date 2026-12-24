import { fireEvent, render, screen } from '@testing-library/react-native';

import type { HistoryNight } from '../../../api/history';
import { historyBoard, nightLine, nightResult } from '../history';
import { HistoryScreen } from '../HistoryScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p) },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: 'g1', user: 'u2' }),
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../api/groups', () => ({
  getGroup: () => Promise.resolve({ id: 'g1', name: 'Friday crew', currency: 'USD' }),
  listGroupMembers: () => Promise.resolve([{ userId: 'u2', displayName: 'Ryan', avatarUrl: null }]),
}));
const mockNight = (id: string, inCents: number, count: number, out: number): HistoryNight => ({
  sessionId: id,
  title: `Night ${id}`,
  startedAt: '2026-12-13T20:00:00Z',
  endedAt: '2026-12-13T23:00:00Z',
  results: { poker_cash: out - inCents },
  details: { poker_cash: { buyInCents: inCents, buyInCount: count, cashOutCents: out } },
});
jest.mock('../../../api/history', () => ({
  getHistory: () => Promise.resolve([mockNight('1', 4000, 2, 6500), mockNight('2', 2000, 1, 0)]),
  countFinishedSessions: () => Promise.resolve(5),
}));

test("a night's line has the buy-ins and the cash-out", () => {
  expect(nightLine(mockNight('1', 4000, 2, 6500), 'USD')).toBe('Buy in (2x) $40.00 · Cash out $65.00');
  expect(nightResult(mockNight('1', 4000, 2, 6500))).toBe(2500);
  // A game this version of the app doesn't know is left out rather than breaking the page.
  expect(nightLine({ ...mockNight('1', 1, 1, 1), results: { blackjack: 5 } }, 'USD')).toBe('');
});

test('nobody with no sessions has a best or worst night', () => {
  expect(historyBoard([], 5, String)).toEqual([{ label: 'Sessions played', value: '0 of 5' }]);
});

test('every session someone played in the group is listed, and opens', async () => {
  await render(<HistoryScreen />);
  expect(await screen.findByText('Ryan')).toBeTruthy();
  expect(screen.getByText('2 of 5')).toBeTruthy();
  expect(screen.getByText('Buy in $20.00 · Cash out $0.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Open Night 2' }));
  expect(mockPush).toHaveBeenCalledWith('/session/2');
});
