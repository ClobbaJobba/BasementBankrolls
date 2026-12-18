import { describePokerSettings, validatePokerSettings } from '../poker_cash/settings';
import { chipsOf, chipTotal, describeChips, describeCounts, standardCounts, standardStackCents } from '../poker_cash/chips';

const base = { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 };

test('an empty object is a custom game and is fine', () => {
  expect(validatePokerSettings({})).toBeNull();
});

test('basic stakes are fine', () => {
  expect(validatePokerSettings(base)).toBeNull();
  expect(validatePokerSettings({ ...base, defaultBuyInCents: 2000, minBuyInCents: 1000, maxBuyInCents: 4000 })).toBeNull();
});

test.each([
  [{ ...base, variant: '' }, 'variant'],
  [{ ...base, variant: 'x'.repeat(21) }, 'variant'],
  [{ ...base, smallBlindCents: 0 }, 'small_blind'],
  [{ variant: 'NLH', bigBlindCents: 20 }, 'small_blind'],
  [{ ...base, bigBlindCents: 5 }, 'big_blind'],
  [{ ...base, defaultBuyInCents: 0 }, 'default_buy_in'],
  [{ ...base, minBuyInCents: -1 }, 'min_buy_in'],
  [{ ...base, maxBuyInCents: 1.5 }, 'max_buy_in'],
  [{ ...base, minBuyInCents: 2000, maxBuyInCents: 1000 }, 'max_below_min'],
])('%j is rejected as %s', (settings, error) => {
  expect(validatePokerSettings(settings)).toBe(error);
});

test('settings are described in one line', () => {
  expect(describePokerSettings({}, 'USD')).toBe('Custom game');
  expect(describePokerSettings(base, 'USD')).toBe('NLH $0.10/$0.20');
  expect(describePokerSettings({ ...base, defaultBuyInCents: 2000 }, 'USD')).toBe('NLH $0.10/$0.20 · buy-in $20.00');
});

describe('chips', () => {
  const chips = [
    { color: 'white', valueCents: 25, standardCount: 8 },
    { color: 'red', valueCents: 100, standardCount: 4 },
    { color: 'black', valueCents: 500 },
  ];

  test('a valid chip set passes', () => {
    expect(validatePokerSettings({ ...base, chips })).toBeNull();
    expect(validatePokerSettings({ ...base, chips: [] })).toBeNull();
  });

  test.each([
    [[{ color: 'red', valueCents: 0 }]],
    [[{ color: 'red', valueCents: 1.5 }]],
    [[{ color: 'mauve', valueCents: 100 }]],
    [[{ color: 'red', valueCents: 100 }, { color: 'red', valueCents: 500 }]],
    [[{ color: 'red', valueCents: 100, standardCount: -1 }]],
  ])('%j is rejected', (bad) => {
    expect(validatePokerSettings({ ...base, chips: bad })).toBe('chips');
  });

  test('counts turn into money', () => {
    expect(chipTotal(chips, { white: 3, black: 2 })).toBe(1075);
    expect(chipTotal(chips, {})).toBe(0);
    expect(standardCounts(chips)).toEqual({ white: 8, red: 4, black: 0 });
    expect(standardStackCents(chips)).toBe(600);
    expect(standardStackCents([{ color: 'red', valueCents: 100 }])).toBeUndefined();
  });

  test('chips and counts are described in words', () => {
    expect(describeChips(chips, 'USD')).toBe('White $0.25 · Red $1.00 · Black $5.00');
    expect(describeCounts(chips, { white: 8, black: 1 })).toBe('8 white, 1 black');
    expect(describeCounts(chips, {})).toBe('No chips');
    expect(chipsOf({})).toEqual([]);
    expect(chipsOf({ chips })).toEqual(chips);
    expect(chipsOf({ chips: [chips[2], chips[0]] }).map((c) => c.color)).toEqual(['white', 'black']);
  });
});
