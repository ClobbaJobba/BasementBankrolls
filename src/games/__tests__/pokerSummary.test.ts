import type { BuyIn, SessionPlayer } from '../../api/types';
import { potMessage } from '../poker_cash/PokerPanel';
import { summarizePoker, unaccountedFor } from '../poker_cash/summary';

const player = (id: string, cash: number | null): SessionPlayer =>
  ({ id, session_id: 's', user_id: id, display_name: id, is_live: cash === null, cash_out_cents: cash, cash_out_approved: false, log: null, created_at: '' }) as SessionPlayer;
const buyIn = (playerId: string, amount: number): BuyIn =>
  ({ id: `${playerId}-${amount}`, session_id: 's', player_id: playerId, amount_cents: amount, entered_by: null, created_at: '' }) as BuyIn;

test('adds up each player and the pot', () => {
  const s = summarizePoker([player('a', null), player('b', null)], [buyIn('a', 2000), buyIn('a', 2000), buyIn('b', 2000)]);
  expect(s.pot).toBe(6000);
  expect(s.lines[0].buyInTotal).toBe(4000);
  expect(s.lines[0].result).toBeNull();
  expect(s.allCashedOut).toBe(false);
  expect(s.difference).toBeNull();
});

test('once everyone has a chip stack, shows results and whether it adds up', () => {
  const s = summarizePoker([player('a', 5000), player('b', 900)], [buyIn('a', 4000), buyIn('b', 2000)]);
  expect(s.lines.map((l) => l.result)).toEqual([1000, -1100]);
  expect(s.allCashedOut).toBe(true);
  expect(s.difference).toBe(-100);
});

describe('what is still unaccounted for in the pot', () => {
  test('is the pot minus every cash-out so far', () => {
    const s = summarizePoker(
      [player('a', 3000), player('b', null), player('c', null)],
      [buyIn('a', 2000), buyIn('b', 2000), buyIn('c', 2000)],
    );
    expect(unaccountedFor(s)).toBe(3000);
  });
  test('is zero when the only buy-in is already cashed out, even while changing that cash-out', () => {
    const s = summarizePoker([player('a', 2000)], [buyIn('a', 2000)]);
    expect(unaccountedFor(s)).toBe(0);
  });
  test('reads as money left, or as an overshoot', () => {
    const money = (c: number) => `$${c / 100}`;
    expect(potMessage(3000, money)).toBe('$30 still unaccounted for in the pot.');
    expect(potMessage(-500, money)).toBe('The cash-outs are already $5 more than the pot.');
  });
});
