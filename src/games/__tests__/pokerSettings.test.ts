import { describePokerSettings, validatePokerSettings } from '../poker_cash/settings';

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
