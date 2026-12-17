import type { MyResultRow } from '../../../api/stats';
import { summarize } from '../statsSummary';

const row = (session: string, day: number, result: number, stake: number, hours: number, extra: Partial<MyResultRow> = {}): MyResultRow => ({
  session_id: session,
  group_id: 'g',
  group_name: 'G',
  is_personal: false,
  currency: 'USD',
  game_kind: 'poker_cash',
  started_at: new Date(Date.UTC(2026, 11, day, 18)).toISOString(),
  ended_at: new Date(Date.UTC(2026, 11, day, 18 + hours)).toISOString(),
  result_cents: result,
  stake_cents: stake,
  ...extra,
});

test('adds up a bankroll', () => {
  const [s] = summarize([
    row('a', 1, 5000, 10000, 4),
    row('b', 2, 2000, 10000, 2),
    row('c', 3, -3000, 20000, 0), // a log without times: no hourly
    row('d', 4, 1000, 5000, 1),
    row('d', 4, -500, 2000, 1, { game_kind: 'flips' }), // same session, another game: counted once
  ]);
  expect(s.netCents).toBe(4500);
  expect(s.stakeCents).toBe(47000);
  expect(s.sessions).toBe(4);
  expect(s.averageStakeCents).toBe(11750);
  expect(s.hourlyCents).toBe(Math.round(7500 / 7));
  expect(s.winRate).toBe(0.75);
  expect(s.biggestWinCents).toBe(5000);
  expect(s.biggestLossCents).toBe(-3000);
  expect(s.longestWinStreak).toBe(2);
});

test('keeps currencies apart and copes with nothing', () => {
  expect(summarize([])).toEqual([]);
  const out = summarize([row('a', 1, 100, 100, 1), row('b', 1, 100, 100, 1, { currency: 'EUR' })]);
  expect(out.map((s) => s.currency).sort()).toEqual(['EUR', 'USD']);
  expect(summarize([row('a', 1, -100, 100, 0)])[0]).toMatchObject({ hourlyCents: null, biggestWinCents: null, longestWinStreak: 0 });
});
