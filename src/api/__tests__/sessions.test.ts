import { supabase } from '../../lib/supabase';
import { loadSession } from '../sessions';

jest.mock('../../lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('../../games/registry', () => ({ getGame: () => ({ key: 'x' }), allGames: () => [], liveGames: () => [] }));

/** A query that answers with this whatever is chained on it. */
function answer(data: unknown) {
  const q: Record<string, unknown> = { then: (ok: (r: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok) };
  for (const m of ['select', 'eq', 'single', 'order']) q[m] = () => q;
  return q;
}
const mine = { id: 'p1', display_name: 'Me', cash_out_cents: 500 };

function database(visibility: string) {
  const tables: Record<string, unknown> = {
    sessions: { id: 's1', status: 'ended', game_kind: 'x', groups: { name: 'House', visibility } },
    session_players: [mine],
    session_cohosts: [],
    session_results: [],
  };
  (supabase.from as jest.Mock).mockImplementation((t: string) => answer(tables[t]));
}

test('a discreet group gives the seats you cannot read, with their places', async () => {
  database('discreet');
  (supabase.rpc as jest.Mock).mockReturnValue(answer({ view: 'ranks', seats: [{ ...mine, place: 2 }, { id: 'p2', display_name: 'Ryan', cash_out_cents: null, place: 1 }] }));
  const d = await loadSession('s1');
  expect(supabase.rpc).toHaveBeenCalledWith('session_seats', { p_session: 's1' });
  expect(d.numbers).toBe('ranks');
  expect(d.players.map((p) => p.display_name)).toEqual(['Me', 'Ryan']);
  expect(d.places).toEqual({ p1: 2, p2: 1 });
});

test('any other group reads the table as it is', async () => {
  (supabase.rpc as jest.Mock).mockClear();
  database('private');
  const d = await loadSession('s1');
  expect(supabase.rpc).not.toHaveBeenCalled();
  expect(d).toMatchObject({ numbers: 'full', places: {}, players: [mine] });
});
