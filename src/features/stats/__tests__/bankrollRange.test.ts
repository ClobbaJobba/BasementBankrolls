import { bankrollRange, DEFAULT_PERIOD } from '../bankrollRange';

const now = new Date(2026, 11, 13, 15, 30); // Dec 13 2026, 3:30 pm local

test('the default time frame is the past year', () => {
  expect(DEFAULT_PERIOD).toBe('year');
  expect(bankrollRange('year', now)).toEqual({ from: new Date(2025, 11, 13, 15, 30).toISOString() });
});

test('past week and past month count back from now', () => {
  expect(bankrollRange('week', now).from).toBe(new Date(2026, 11, 6, 15, 30).toISOString());
  expect(bankrollRange('month', now).from).toBe(new Date(2026, 10, 13, 15, 30).toISOString());
  expect(bankrollRange('week', now).to).toBeUndefined();
});

test('a custom range covers whole days, including all of the last day', () => {
  const r = bankrollRange('custom', now, { from: new Date(2026, 10, 1, 9), to: new Date(2026, 10, 30, 22) });
  expect(r).toEqual({ from: new Date(2026, 10, 1).toISOString(), to: new Date(2026, 11, 1).toISOString() });
});
