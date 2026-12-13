import type { BuyIn, SessionPlayer } from '../../api/types';
import { summarizePoker } from '../poker_cash/summary';

const player = (id: string, cash: number | null): SessionPlayer =>
  ({ id, session_id: 's', user_id: id, display_name: id, is_live: cash === null, cash_out_cents: cash, hidden_from_profile: false, created_at: '' }) as SessionPlayer;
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
