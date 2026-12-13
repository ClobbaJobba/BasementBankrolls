import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { loadSession } from '../../../api/sessions';
import { useLiveSession } from '../useLiveSession';

jest.mock('../../../api/sessions', () => ({
  loadSession: jest.fn(),
  gamesForSession: () => [{ realtimeTables: ['buy_ins'] }],
}));
jest.mock('../../../lib/supabase', () => {
  const channel: Record<string, jest.Mock> = {};
  channel.on = jest.fn(() => channel);
  channel.subscribe = jest.fn(() => channel);
  return { supabase: { channel: jest.fn(() => channel), removeChannel: jest.fn() } };
});

const load = loadSession as jest.Mock;
const startedAt = '2026-12-13T20:00:00Z';

beforeEach(() => {
  load.mockReset();
  load.mockResolvedValue({
    session: { id: 's1', game_kind: 'poker_cash', started_at: startedAt, ended_at: null, status: 'live' },
    players: [],
    currency: 'USD',
    gameData: {},
  });
});

test('the timer counts from the server start time, not from when the screen opened', async () => {
  const ninetyMinutesLater = () => new Date('2026-12-13T21:30:00Z');
  const { result } = await renderHook(() => useLiveSession('s1', ninetyMinutesLater));
  await waitFor(() => expect(result.current.elapsed).toBe('1:30'));
});

test('coming back to the app reloads the session', async () => {
  let listener: ((s: string) => void) | undefined;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, fn) => {
    listener = fn as (s: string) => void;
    return { remove: jest.fn() };
  });
  await renderHook(() => useLiveSession('s1'));
  await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
  await act(async () => listener?.('active'));
  await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
});
