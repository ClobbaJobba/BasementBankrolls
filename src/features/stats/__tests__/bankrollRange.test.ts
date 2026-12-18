import { bankrollRange, DEFAULT_PERIOD } from '../bankrollRange';

const now = new Date(2026, 11, 13, 15, 30); // Dec 13 2026, 3:30 pm local

test('the default time frame is all time, with no start', () => {
  expect(DEFAULT_PERIOD).toBe('all');
  expect(bankrollRange('all', now)).toEqual({});
});

test('7, 30 and 90 days count back from now', () => {
  expect(bankrollRange('7d', now)).toEqual({ from: new Date(2026, 11, 6, 15, 30).toISOString() });
  expect(bankrollRange('30d', now).from).toBe(new Date(2026, 10, 13, 15, 30).toISOString());
  expect(bankrollRange('90d', now).from).toBe(new Date(2026, 8, 14, 15, 30).toISOString());
});

test('YTD starts at midnight on January 1', () => {
  expect(bankrollRange('ytd', now)).toEqual({ from: new Date(2026, 0, 1).toISOString() });
});

test('a custom range covers whole days, including all of the last day', () => {
  const r = bankrollRange('custom', now, { from: new Date(2026, 10, 1, 9), to: new Date(2026, 10, 30, 22) });
  expect(r).toEqual({ from: new Date(2026, 10, 1).toISOString(), to: new Date(2026, 11, 1).toISOString() });
});
