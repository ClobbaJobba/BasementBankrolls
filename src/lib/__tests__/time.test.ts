import { dateWindow, formatDuration, formatElapsed, formatSessionTimes } from '../time';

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

describe('formatSessionTimes', () => {
  const tz = 'America/New_York';
  test('start and end on the same night', () => {
    expect(formatSessionTimes('2026-12-14T01:05:00Z', '2026-12-14T04:30:00Z', tz)).toBe('Dec 13, 8:05 PM – 11:30 PM');
  });
  test('past midnight shows both dates', () => {
    expect(formatSessionTimes('2026-12-14T03:00:00Z', '2026-12-14T06:10:00Z', tz)).toBe('Dec 13, 10:00 PM – Dec 14, 1:10 AM');
  });
  test('a personal log without times shows just the date', () => {
    expect(formatSessionTimes('2026-12-13T17:00:00Z', '2026-12-13T17:00:00Z', tz)).toBe('Dec 13');
  });
  test('a live session shows when it started', () => {
    expect(formatSessionTimes('2026-12-14T01:05:00Z', null, tz)).toBe('Started Dec 13, 8:05 PM');
  });
});

test('formatDuration', () => {
  expect(formatDuration('2026-12-13T20:00:00Z', '2026-12-13T23:25:00Z')).toBe('3h 25m');
  expect(formatDuration('2026-12-13T20:00:00Z', '2026-12-13T20:45:00Z')).toBe('45m');
});
