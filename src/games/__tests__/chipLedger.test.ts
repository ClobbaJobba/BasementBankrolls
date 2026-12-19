import { chipLedger, colourMismatches, countsOf } from '../poker_cash/chips';

const chips = [
  { color: 'white', valueCents: 25, standardCount: 8 },
  { color: 'red', valueCents: 100, standardCount: 4 },
];

test('counts chips in and out by colour', () => {
  const ledger = chipLedger(
    chips,
    [{ chip_counts: { white: 8, red: 4 } }, { chip_counts: { white: 8, red: 4 } }],
    [{ cash_out_cents: 700, cash_out_chips: { white: 12, red: 4 } }, { cash_out_cents: null }],
  );
  expect(ledger.colours.map((c) => [c.chip.color, c.in, c.out, c.left])).toEqual([
    ['white', 16, 12, 4],
    ['red', 8, 4, 4],
  ]);
  expect(ledger.typedBuyIns).toBe(0);
  expect(ledger.typedCashOuts).toBe(0);
});

test('typed amounts are counted apart, not split by colour', () => {
  const ledger = chipLedger(chips, [{ chip_counts: null }, { chip_counts: { red: 2 } }], [{ cash_out_cents: 300, cash_out_chips: null }]);
  expect(ledger.typedBuyIns).toBe(1);
  expect(ledger.typedCashOuts).toBe(1);
  expect(ledger.colours[1]).toMatchObject({ in: 2, out: 0, left: 2 });
});

test('names the colours that do not add up', () => {
  const ledger = chipLedger(chips, [{ chip_counts: { white: 8, red: 4 } }], [{ cash_out_cents: 600, cash_out_chips: { white: 4, red: 5 } }]);
  expect(colourMismatches(ledger)).toEqual(['4 white not cashed out', '1 red too many cashed out']);
});

test('reads only whole, non-negative counts', () => {
  expect(countsOf({ white: 3, red: -1, blue: 1.5 })).toEqual({ white: 3 });
  expect(countsOf(null)).toBeNull();
  expect(countsOf([1, 2])).toBeNull();
});
