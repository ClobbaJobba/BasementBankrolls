import { ledgerDifference, pickResult, resultViews } from '../results';

describe('pickResult', () => {
  test('combined adds every game type', () => {
    expect(pickResult({ poker_cash: 1000, flips: -300 }, 'combined')).toBe(700);
  });
  test('a single game type returns just that game', () => {
    expect(pickResult({ poker_cash: 1000, flips: -300 }, 'flips')).toBe(-300);
  });
  test('a game type with no results counts as 0', () => {
    expect(pickResult({ poker_cash: 1000 }, 'flips')).toBe(0);
  });
});

describe('resultViews', () => {
  test('lists each game type that has results, then Combined', () => {
    expect(resultViews([{ poker_cash: 100 }, { flips: 5, poker_cash: 0 }])).toEqual([
      'poker_cash',
      'flips',
      'combined',
    ]);
  });
});

describe('ledgerDifference', () => {
  test('is 0 when cash-outs match buy-ins', () => {
    expect(
      ledgerDifference([
        { buyInsCents: [4000], cashOutCents: 5000 },
        { buyInsCents: [2000], cashOutCents: 1000 },
      ]),
    ).toBe(0);
  });
  test('is negative when cash-outs come up short', () => {
    expect(
      ledgerDifference([
        { buyInsCents: [4000], cashOutCents: 5000 },
        { buyInsCents: [2000], cashOutCents: 900 },
      ]),
    ).toBe(-100);
  });
  test('players without a chip stack yet count as 0', () => {
    expect(ledgerDifference([{ buyInsCents: [2000], cashOutCents: null }])).toBe(-2000);
  });
});
