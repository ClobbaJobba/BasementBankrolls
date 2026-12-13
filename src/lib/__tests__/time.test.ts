import { dateWindow, formatElapsed } from '../time';

const start = new Date('2026-12-13T20:00:00Z');
const plus = (minutes: number) => new Date(start.getTime() + minutes * 60_000);

describe('formatElapsed', () => {
  test.each([
    [0, '0:00'],
    [5, '0:05'],
    [67, '1:07'],
    [720, '12:00'],
    [90.9, '1:30'],
  ])('%p minutes shows %p', (minutes, text) => {
    expect(formatElapsed(start, plus(minutes))).toBe(text);
  });

  test('a clock slightly behind the server never shows a negative time', () => {
    expect(formatElapsed(start, plus(-2))).toBe('0:00');
  });
});

describe('dateWindow', () => {
  const ny = 'America/New_York';

  test('"this month" starts at midnight on the 1st in the user\'s time zone', () => {
    // 11 PM on Jan 31 in New York is already Feb 1 in UTC.
    const now = new Date('2026-02-01T04:00:00Z');
    expect(dateWindow('month', now, ny)).toEqual({ from: new Date('2026-01-01T05:00:00Z'), to: null });
  });

  test('"this year" starts at midnight on Jan 1 local time', () => {
    const now = new Date('2026-07-04T16:00:00Z');
    expect(dateWindow('year', now, ny)).toEqual({ from: new Date('2026-01-01T05:00:00Z'), to: null });
  });

  test('handles daylight saving time (July month start is UTC-4)', () => {
    const now = new Date('2026-07-15T12:00:00Z');
    expect(dateWindow('month', now, ny).from).toEqual(new Date('2026-07-01T04:00:00Z'));
  });

  test('"all time" has no limits', () => {
    expect(dateWindow('all', new Date(), ny)).toEqual({ from: null, to: null });
  });
});
