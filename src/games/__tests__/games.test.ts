import { flipPot, flipResult } from '../flips/results';
import { pokerResult } from '../poker_cash/results';
import { allGames, getGame, liveGames, loggedGames, registerGame } from '../registry';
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
  const flip = { priceCents: 2000, winnerId: 'C', playerIds: ['A', 'B', 'C', 'D'] };
  test('the winner takes the pot: the price from every other player', () => {
    expect(flipResult('C', flip)).toBe(6000);
  });
  test('everyone else loses the price', () => {
    expect(flipResult('A', flip)).toBe(-2000);
    expect(flipResult('D', flip)).toBe(-2000);
  });
  test('a heads-up flip is plus or minus the price', () => {
    const headsUp = { priceCents: 500, winnerId: 'A', playerIds: ['A', 'B'] };
    expect(flipResult('A', headsUp)).toBe(500);
    expect(flipResult('B', headsUp)).toBe(-500);
  });
  test('results add up to zero, and the pot is the price times the players', () => {
    expect(flip.playerIds.reduce((sum, id) => sum + flipResult(id, flip), 0)).toBe(0);
    expect(flipPot(flip)).toBe(8000);
  });
  test('someone not in the flip is at 0', () => {
    expect(flipResult('E', flip)).toBe(0);
  });
});

describe('game registry', () => {
  test('knows poker and flips', () => {
    expect(getGame('poker_cash').label).toBe('Poker');
    expect(getGame('flips').isSideGame).toBe(false);
  });
  test('flips are logged, not played live', () => {
    expect(liveGames().map((g) => g.key)).not.toContain('flips');
    expect(loggedGames().map((g) => g.key)).toEqual(['flips']);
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
