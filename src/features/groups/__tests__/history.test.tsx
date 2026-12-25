import { fireEvent, render, screen } from '@testing-library/react-native';

import type { HistoryNight } from '../../../api/history';
import { historyBoard, nightResult } from '../history';
import { HistoryScreen } from '../HistoryScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p) },
  Stack: { Screen: () => null },
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({ id: 'g1', user: 'u2' }),
}));
const mockPost = (id: string) => ({
  key: `group:${id}:`, kind: 'group', sessionId: id, groupId: 'g1', name: `Night ${id}`, fallbackName: 'Friday crew', groupName: 'Friday crew', currency: 'USD',
  startedAt: '2026-12-13T20:00:00Z', endedAt: '2026-12-13T23:00:00Z', playerCount: 2, players: [], others: [], isPersonal: false,
});
const mockFeed = jest.fn((_args: unknown) => Promise.resolve({ data: [mockPost('1'), mockPost('2')], error: null }));
jest.mock('../../../lib/supabase', () => ({ supabase: { rpc: (_name: string, args: unknown) => mockFeed(args) } }));
jest.mock('../../../api/photos', () => ({ signPhotoUrls: () => Promise.resolve({}) }));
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

test("a night's result adds up its games", () => {
  expect(nightResult(mockNight('1', 4000, 2, 6500))).toBe(2500);
});

test('nobody with no sessions has a best or worst night', () => {
  expect(historyBoard([], 5, String)).toEqual([{ label: 'Sessions played', value: '0 of 5' }]);
});

test('every session someone played in the group is listed, and opens', async () => {
  await render(<HistoryScreen />);
  expect(await screen.findByText('Ryan')).toBeTruthy();
  expect(screen.getByText('2 of 5')).toBeTruthy();
  expect(screen.getByText('December 2026')).toBeTruthy();
  expect(screen.getByText('In $20.00 · out $0.00')).toBeTruthy();
  // The post loads when its row opens, from the moment the session started.
  expect(mockFeed).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: /^Night 2, / }));
  expect(await screen.findByText('Session recap')).toBeTruthy();
  expect(mockFeed).toHaveBeenCalledWith(
    expect.objectContaining({ p_view: 'sessions', p_filters: { groupIds: ['g1'], from: '2026-12-13T20:00:00Z', to: '2026-12-13T20:00:00.001Z' } }),
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Open Night 2' }));
  expect(mockPush).toHaveBeenCalledWith('/session/2');
});
