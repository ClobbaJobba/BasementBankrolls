import { buildRecap, recapFromPost, recapFromSession, recapSubtitle, type RecapPlayer } from '../recap';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));

const poker = (name: string, buyIns: number[], cashOut: number): RecapPlayer => {
  const inCents = buyIns.reduce((s, a) => s + a, 0);
  return { name, resultCents: cashOut - inCents, details: { poker_cash: { buyInCents: inCents, buyInCount: buyIns.length, cashOutCents: cashOut } } };
};

test('pot, top 3 winners, the biggest loser and the biggest swing', () => {
  const recap = buildRecap([
    poker('Amy', [2000], 4000),
    poker('Bob', [2000, 2000, 2000, 2000], 11000),
    poker('Cara', [2000], 3000),
    poker('Dan', [2000], 2000),
    poker('Eve', [2000, 2000], 0),
    poker('Finn', [2000], 0),
  ]);
  expect(recap).not.toBeNull();
  expect(recap?.playerCount).toBe(6);
  expect(recap?.potCents).toBe(20000);
  expect(recap?.winners).toEqual([
    { name: 'Bob', resultCents: 3000 },
    { name: 'Amy', resultCents: 2000 },
    { name: 'Cara', resultCents: 1000 },
  ]);
  expect(recap?.losers).toEqual([{ name: 'Eve', resultCents: -4000 }]);
  // Bob was down $80 after 4 buy-ins and finished +$30. Eve rebought too but cashed out less.
  expect(recap?.swing).toEqual({ name: 'Bob', inCents: 8000, entries: 4, resultCents: 3000 });
  expect(recap?.even).toBe(false);
});

test('no card for a solo game', () => {
  expect(buildRecap([poker('Amy', [2000], 3000)])).toBeNull();
  expect(buildRecap([])).toBeNull();
});

test('2 players: one winner, one loser, no swing without a rebuy', () => {
  const recap = buildRecap([poker('Amy', [2000], 3000), poker('Bob', [2000], 1000)]);
  expect(recap?.winners).toEqual([{ name: 'Amy', resultCents: 1000 }]);
  expect(recap?.losers).toEqual([{ name: 'Bob', resultCents: -1000 }]);
  expect(recap?.swing).toBeNull();
});

test('ties are listed together', () => {
  const recap = buildRecap([
    poker('Amy', [2000], 3000),
    poker('Bob', [2000], 3000),
    poker('Cara', [2000], 3000),
    poker('Dan', [2000], 3000),
    poker('Eve', [2000], 0),
    poker('Finn', [2000], 0),
  ]);
  expect(recap?.winners.map((w) => w.name)).toEqual(['Amy', 'Bob', 'Cara', 'Dan']);
  expect(recap?.losers.map((w) => w.name)).toEqual(['Eve', 'Finn']);
});

test('an even night', () => {
  const recap = buildRecap([poker('Amy', [2000], 2000), poker('Bob', [2000], 2000)]);
  expect(recap?.even).toBe(true);
  expect(recap?.winners).toEqual([]);
  expect(recap?.losers).toEqual([]);
});

test('a flip: the pot is the price times the players, with no swing', () => {
  const flip = (name: string, result: number): RecapPlayer => ({ name, resultCents: result, details: { flips: { priceCents: 2000, players: 4 } } });
  const recap = buildRecap([flip('Amy', 6000), flip('Bob', -2000), flip('Cara', -2000), flip('Dan', -2000)]);
  expect(recap?.potCents).toBe(8000);
  expect(recap?.winners).toEqual([{ name: 'Amy', resultCents: 6000 }]);
  expect(recap?.losers.map((l) => l.name)).toEqual(['Bob', 'Cara', 'Dan']);
  expect(recap?.swing).toBeNull();
});

test('older servers without buyInCount count each player as one buy-in', () => {
  const recap = buildRecap([
    { name: 'Amy', resultCents: 1000, details: { poker_cash: { buyInCents: 4000, cashOutCents: 5000 } } },
    { name: 'Bob', resultCents: -1000, details: { poker_cash: { buyInCents: 2000, cashOutCents: 1000 } } },
  ]);
  expect(recap?.potCents).toBe(6000);
  expect(recap?.swing).toBeNull();
});

test('a game the app does not know still gets winners, just no pot', () => {
  const recap = buildRecap([
    { name: 'Amy', resultCents: 500, details: { mystery: { x: 1 } } },
    { name: 'Bob', resultCents: -500, details: {} },
  ]);
  expect(recap?.potCents).toBeNull();
  expect(recap?.winners).toEqual([{ name: 'Amy', resultCents: 500 }]);
});

const post = {
  kind: 'person' as const, sessionId: null, name: 'Big Friday', fallbackName: 'Friday', groupName: 'Friday', currency: 'USD',
  startedAt: '2026-12-13T20:00:00', endedAt: '2026-12-14T01:00:00', playerCount: 2, isPersonal: false,
  players: [{ userId: 'a', name: 'Alice', username: 'alice', results: { poker_cash: 1000 }, details: { poker_cash: { buyInCents: 2000, buyInCount: 1, cashOutCents: 3000 } }, log: null, photos: [] }],
  others: [{ name: 'Unknown Player 1', results: { poker_cash: -1000 }, details: { poker_cash: { buyInCents: 2000, buyInCount: 1, cashOutCents: 1000 } } }],
};

test('a feed post uses everyone on it, redacted names and all', () => {
  const recap = recapFromPost(post);
  expect(recap?.winners).toEqual([{ name: 'Alice', resultCents: 1000 }]);
  expect(recap?.losers).toEqual([{ name: 'Unknown Player 1', resultCents: -1000 }]);
  expect(recap?.potCents).toBe(4000);
});

test('personal logs get no card', () => {
  expect(recapFromPost({ ...post, isPersonal: true })).toBeNull();
});

const sessionPlayer = (id: string, name: string, cashOut: number) => ({
  id, display_name: name, cash_out_cents: cashOut, cash_out_approved: true, created_at: '', is_live: false, log: null, session_id: 's', user_id: id,
});
const buyIn = (player: string, cents: number) => ({ id: `${player}${cents}`, player_id: player, amount_cents: cents, session_id: 's', created_at: '', approved: true });

test("an ended session's page builds the card from its own buy-ins, preferring saved results", () => {
  const view = {
    session: { status: 'ended', game_kind: 'poker_cash' },
    players: [sessionPlayer('a', 'Amy', 5000), sessionPlayer('b', 'Bob', 1000)],
    gameData: { poker_cash: { buyIns: [buyIn('a', 2000), buyIn('a', 2000), buyIn('b', 2000)] } },
  } as never;
  const recap = recapFromSession(view, ['poker_cash']);
  expect(recap?.potCents).toBe(6000);
  expect(recap?.winners).toEqual([{ name: 'Amy', resultCents: 1000 }]);
  expect(recap?.swing).toEqual({ name: 'Amy', inCents: 4000, entries: 2, resultCents: 1000 });

  const fixed = recapFromSession(view, ['poker_cash'], [
    { player_id: 'a', result_cents: 1500 },
    { player_id: 'b', result_cents: -1500 },
  ]);
  expect(fixed?.winners).toEqual([{ name: 'Amy', resultCents: 1500 }]);
});

test('a live session gets no card yet', () => {
  expect(recapFromSession({ session: { status: 'live' }, players: [], gameData: {} } as never, ['poker_cash'])).toBeNull();
});

test('the subtitle: group, day and how long it ran', () => {
  expect(recapSubtitle('Friday', '2026-12-13T20:00:00Z', '2026-12-14T00:10:00Z', 'UTC')).toBe('Friday · Dec 13 · 4h 10m');
  // A logged game (same start and end) has no running time.
  expect(recapSubtitle('Friday', '2026-12-13T20:00:00Z', '2026-12-13T20:00:00Z', 'UTC')).toBe('Friday · Dec 13');
});

test("players' comments come along, trimmed, and blank ones are dropped", () => {
  const recap = buildRecap([
    { ...poker('Amy', [2000], 3000), log: '  Ran hot  ' },
    { ...poker('Bob', [2000], 1000), log: '   ' },
  ]);
  expect(recap?.winners).toEqual([{ name: 'Amy', resultCents: 1000, log: 'Ran hot' }]);
  expect(recap?.losers).toEqual([{ name: 'Bob', resultCents: -1000 }]);
});
