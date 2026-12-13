import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState } from 'react-native';

import { loadSession } from '../../../api/sessions';
import { supabase } from '../../../lib/supabase';
import { useLiveSession } from '../useLiveSession';

jest.mock('../../../api/sessions', () => ({
  loadSession: jest.fn(),
  gamesForSession: () => [{ realtimeTables: ['buy_ins'] }],
}));
// Behaves like the real client: asking for a channel name that's already open returns that same
// channel, and adding listeners to a channel after subscribe() throws.
jest.mock('../../../lib/supabase', () => {
  const open = new Map<string, Record<string, unknown>>();
  const channel = jest.fn((name: string) => {
    const existing = open.get(name);
    if (existing) return existing;
    const chan: Record<string, unknown> = { name, subscribed: false };
    chan.on = jest.fn(() => {
      if (chan.subscribed) throw new Error(`cannot add \`postgres_changes\` callbacks for realtime:${name} after \`subscribe()\`.`);
      return chan;
    });
    chan.subscribe = jest.fn(() => {
      chan.subscribed = true;
      return chan;
    });
    open.set(name, chan);
    return chan;
  });
  const removeChannel = jest.fn((chan: { name: string }) => open.delete(chan.name));
  return { supabase: { channel, removeChannel } };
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

test('two screens can follow the same session at once (table screen + cash-out on top)', async () => {
  (supabase.channel as jest.Mock).mockClear();
  (supabase.removeChannel as jest.Mock).mockClear();
  const table = await renderHook(() => useLiveSession('s1'));
  await waitFor(() => expect(table.result.current.data).not.toBeNull());
  const cashOut = await renderHook(() => useLiveSession('s1'));
  await waitFor(() => expect(cashOut.result.current.data).not.toBeNull());
  const names = (supabase.channel as jest.Mock).mock.calls.map((c) => c[0] as string);
  expect(names).toHaveLength(2);
  expect(names[0]).not.toBe(names[1]);
  // Closing the cash-out screen only removes its own channel.
  await act(async () => cashOut.unmount());
  const removed = (supabase.removeChannel as jest.Mock).mock.calls.map((c) => (c[0] as { name: string }).name);
  expect(removed).toEqual([names[1]]);
  await act(async () => table.unmount());
});
