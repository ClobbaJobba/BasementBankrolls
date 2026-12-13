import { flipsResult } from '../flips/results';
import { pokerResult } from '../poker_cash/results';
import { allGames, getGame, registerGame } from '../registry';
import { resultViews, pickResult } from '../../lib/results';

describe('poker', () => {
  test('result is chip stack minus buy-ins', () => {
    expect(pokerResult([2000, 2000], 5000)).toBe(1000);
  });
  test('busting out loses every buy-in', () => {
    expect(pokerResult([2000, 1000], 0)).toBe(-3000);
  });
});

describe('flips', () => {
  const flips = [
    { aId: 'A', bId: 'B', winnerId: 'A', amountCents: 1000 },
    { aId: 'B', bId: 'A', winnerId: 'B', amountCents: 500 },
  ];
  test('adds wins and subtracts losses', () => {
    expect(flipsResult('A', flips)).toBe(500);
    expect(flipsResult('B', flips)).toBe(-500);
  });
  test('a player in no flips is at 0', () => {
    expect(flipsResult('C', flips)).toBe(0);
  });
});

describe('game registry', () => {
  test('knows poker and flips', () => {
    expect(getGame('poker_cash').label).toBe('Poker');
    expect(getGame('flips').isSideGame).toBe(false);
  });
  test('an unknown game type throws', () => {
    expect(() => getGame('blackjack')).toThrow('unknown_game');
  });
  test('a new game type plugs in without changing shared code', () => {
    registerGame({ key: 'blackjack', label: 'Blackjack', isSideGame: false });
    expect(allGames().map((g) => g.key)).toContain('blackjack');
    expect(pickResult({ poker_cash: 100, blackjack: -40 }, 'combined')).toBe(60);
    expect(resultViews([{ blackjack: -40 }])).toEqual(['blackjack', 'combined']);
  });
});
