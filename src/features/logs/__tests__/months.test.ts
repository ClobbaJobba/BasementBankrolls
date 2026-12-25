import type { FeedPost } from '../../../api/feed';
import { monthSections, monthSummary } from '../months';

const post = (sortAt: string, cents: number, currency = 'USD', userId = 'me'): FeedPost => ({
  kind: 'person',
  sessionId: 's',
  name: null,
  fallbackName: 'x',
  groupName: null,
  currency,
  startedAt: sortAt,
  endedAt: sortAt,
  sortAt,
  playerCount: 1,
  players: [{ userId, name: 'Me', username: 'me', results: { poker_cash: cents }, details: {}, log: null, photos: [] }],
  isPersonal: true,
  others: [],
});

test('groups newest-first logs by month with your net and count', () => {
  const s = monthSections(
    [post('2026-12-14T20:00:00', 6500), post('2026-12-02T20:00:00', -1200), post('2026-11-24T20:00:00', 3000)],
    'me',
  );
  expect(s.map((x) => x.title)).toEqual(['December 2026', 'November 2026']);
  expect(s[0].games).toHaveLength(2);
  expect(s[0].netCents).toBe(5300);
  expect(monthSummary(s[0])).toBe('+$53.00 · 2 games');
  expect(monthSummary(s[1])).toBe('+$30.00 · 1 game');
});

test('a month with two currencies shows only its count', () => {
  const s = monthSections([post('2026-12-14T20:00:00', 100), post('2026-12-10T20:00:00', 100, 'EUR')], 'me');
  expect(s[0].netCents).toBeNull();
  expect(monthSummary(s[0])).toBe('2 games');
});

test("a month you didn't play in shows only its count", () => {
  const s = monthSections([post('2026-12-14T20:00:00', 100, 'USD', 'sam'), post('2026-11-10T20:00:00', 500), post('2026-11-03T20:00:00', 900, 'USD', 'sam')], 'me');
  expect(s.map(monthSummary)).toEqual(['1 game', '+$5.00 · 2 games']);
});
