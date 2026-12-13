import { formatMoney, formatStakes, moneyTone, parseMoney } from '../money';

describe('parseMoney', () => {
  test.each([
    ['$20', 2000],
    ['20', 2000],
    ['20.50', 2050],
    ['20.5', 2050],
    ['1,000', 100000],
    ['  $1,234.56 ', 123456],
    ['.25', 25],
    ['0', 0],
    ['€15', 1500],
  ])('parses %p as %p cents', (input, cents) => {
    expect(parseMoney(input)).toEqual({ ok: true, cents });
  });

  test.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['abc', 'invalid'],
    ['20.5.5', 'invalid'],
    ['$', 'invalid'],
    ['1,00', 'invalid'],
    ['-5', 'negative'],
    ['-$5', 'negative'],
    ['20.555', 'too_precise'],
  ])('rejects %p as %p', (input, error) => {
    expect(parseMoney(input)).toEqual({ ok: false, error });
  });

  test('never returns a fractional number of cents', () => {
    const r = parseMoney('0.29');
    expect(r).toEqual({ ok: true, cents: 29 }); // 0.29 * 100 is 28.999... in floating point
  });
});

describe('formatMoney', () => {
  test('shows a plus sign for winnings when asked', () => {
    expect(formatMoney(3000, 'USD', { sign: true })).toBe('+$30.00');
  });
  test('shows losses with a minus sign', () => {
    expect(formatMoney(-1250, 'USD')).toBe('-$12.50');
  });
  test('negative amounts keep their minus sign without sign', () => {
    expect(formatMoney(-1250, 'USD')).toBe('-$12.50');
  });
  test('tone is green for a win, red for a loss, none for even', () => {
    expect([moneyTone(1), moneyTone(-1), moneyTone(0)]).toEqual(['win', 'loss', undefined]);
  });
  test('zero has no sign', () => {
    expect(formatMoney(0, 'USD', { sign: true })).toBe('$0.00');
  });
  test('uses the group currency', () => {
    expect(formatMoney(1000, 'EUR')).toContain('€');
  });
});

describe('formatStakes', () => {
  test('shows small and big blind', () => {
    expect(formatStakes(10, 20, 'USD')).toBe('$0.10/$0.20');
    expect(formatStakes(100, 200, 'GBP')).toBe('£1.00/£2.00');
  });
});
