import { bankHolding } from '../poker_cash/bankChange';
import { pokerCashGame } from '../poker_cash';
import type { BuyIn, SessionPlayer } from '../../api/types';
import { bankNow, cashOutWithDebt, paidByOf } from '../poker_cash/bank';
import { closeChanges, closePayouts, closeTally, tallyLine } from '../poker_cash/closeTable';
import { allowsCredit, paymentsFor, validatePokerSettings, withoutCredit } from '../poker_cash/settings';
import { pendingApprovals, summarizePoker } from '../poker_cash/summary';

jest.mock('../../lib/supabase', () => ({ supabase: {} }));

const player = (id: string, cashOut: number | null, approved = true) =>
  ({ id, user_id: `u-${id}`, display_name: id, cash_out_cents: cashOut, cash_out_approved: approved }) as unknown as SessionPlayer;
const buyIn = (id: string, playerId: string, cents: number, paidBy: string | null, approved = true) =>
  ({ id, player_id: playerId, amount_cents: cents, approved, payment: paidBy ? { paid_by: paidBy } : null }) as unknown as BuyIn;

test('owes $20 and cashes out $80: pay $60; a small cash-out leaves some owed', () => {
  expect(cashOutWithDebt(8000, 2000)).toEqual({ pay: 6000, stillOwes: 0 });
  expect(cashOutWithDebt(500, 2000)).toEqual({ pay: 0, stillOwes: 1500 });
});

test('the bank adds up what came in and went out, who owes it, and who it still has to pay', () => {
  const summary = summarizePoker(
    [player('a', 8000), player('b', 500), player('c', 3000), player('d', null)],
    // However it was paid, paid is paid. One nobody marked counts as paid too.
    [buyIn('1', 'a', 2000, 'owed'), buyIn('2', 'b', 2000, 'owed'), buyIn('3', 'c', 5000, 'cash'), buyIn('4', 'c', 3000, 'app'), buyIn('5', 'd', 1000, null)],
  );
  const bank = bankNow(summary, ['c']);
  expect(bank).toMatchObject({ inCents: 9000, outCents: 3000 });
  const list = (l: typeof bank.owes) => l.map((o) => [o.line.player.id, o.cents]);
  expect(list(bank.owes)).toEqual([['b', 1500]]);
  expect(list(bank.toPay)).toEqual([['a', 6000]]);
});

test('older cash and app buy-ins are both just paid', () => {
  expect(['cash', 'app', 'owed', null].map((p) => paidByOf(buyIn('1', 'a', 1, p)))).toEqual(['paid', 'paid', 'owed', null]);
});

test('what came off a payout for past games is not paid out', () => {
  const summary = summarizePoker([player('a', 5000)], [buyIn('1', 'a', 5000, 'app')]);
  expect(bankNow(summary, ['a'], { a: { limit: 0, past: 0, taken: 2000 } }).outCents).toBe(3000);
});

test('credit is off unless the host turns it on, and never carries over', () => {
  expect(allowsCredit({})).toBe(false);
  expect(allowsCredit({ payments: paymentsFor(false) })).toBe(false);
  expect(allowsCredit({ payments: paymentsFor(true) })).toBe(true);
  expect(withoutCredit({ variant: 'NLH', payments: paymentsFor(true) })).toEqual({ variant: 'NLH' });
  expect(pokerCashGame.settingsForNext?.({ payments: ['app', 'owed'] })).toEqual({});
  expect(validatePokerSettings({ payments: [] })).toBe('payments');
  expect(validatePokerSettings({ payments: ['cash'] })).toBeNull();
});

test('closing the table marks the payouts that need it', () => {
  const { lines } = summarizePoker(
    [player('a', null), player('b', 5000), player('c', 5000), player('d', null), player('me', null)],
    [buyIn('1', 'a', 2000, 'owed')],
  );
  const counted = { a: 5000, b: 5000, c: 6000, d: 0, me: 1000 };
  // a gets 30 after the 20 owed; b is marked already; c's amount changed; d gets nothing; mine isn't for me to mark.
  expect(closePayouts(lines, counted, { paidOut: ['b', 'c'], skipId: 'me' })).toEqual(['a', 'c']);
});

test('closing the table counts what is typed and says what is left', () => {
  const { lines } = summarizePoker([player('a', null), player('b', null)], [buyIn('1', 'a', 2000, 'cash'), buyIn('2', 'b', 2000, 'cash')]);
  const money = (c: number) => `$${c / 100}`;
  expect(tallyLine(closeTally(lines, { a: '15' }), money)).toBe('$25 still to count · 1 player to go');
  expect(tallyLine(closeTally(lines, { a: '15', b: 'x' }), money)).toBe("One of these doesn't look like an amount.");
  expect(tallyLine(closeTally(lines, { a: '15', b: '30' }), money)).toBe('$5 more than the buy-ins');
  expect(tallyLine(closeTally(lines, { a: '0', b: '40' }), money)).toBe('It adds up.');
});

test('saving leaves untouched cash-outs alone and approves the waiting ones it may', () => {
  const { lines } = summarizePoker([player('a', 1000), player('b', 1000, false), player('c', 1000, false), player('d', null)], []);
  const changes = closeChanges(lines, { a: 1000, b: 1000, c: 1000, d: 0 }, (l) => l.player.id !== 'c');
  expect(changes).toEqual({ set: [{ playerId: 'd', cents: 0 }], approve: ['b'] });
});

test("nobody's own numbers are on their list to approve", () => {
  const s = summarizePoker([player('host', null), player('co', 500, false), player('p', null)], [buyIn('1', 'co', 2000, null, false), buyIn('2', 'p', 2000, null, false)]);
  expect(pendingApprovals(s, 'u-host', 'u-host')).toHaveLength(3);
  expect(pendingApprovals(s, 'u-host', 'u-co').map((a) => a.line.player.id)).toEqual(['p']);
});

test('payments are for the bank, and everything else for whoever runs the table', () => {
  const s = summarizePoker([player('host', null), player('bank', null), player('p', null)], [buyIn('1', 'host', 2000, 'app', false), buyIn('2', 'bank', 2000, 'app', false), buyIn('3', 'p', 2000, 'app', false), buyIn('4', 'p', 500, 'cash', false)]);
  const kinds = (viewer: string) => pendingApprovals(s, 'u-host', viewer, 'u-bank').map((a) => `${a.line.player.id} ${a.kind}`);
  // The bank's own buy-in is money they already hold, so the host approves it like any other.
  expect(kinds('u-host')).toEqual(['bank buy_in', 'p buy_in']);
  expect(kinds('u-bank')).toEqual(['host payment', 'p payment', 'p buy_in']);
});

test('the next bank needs what was paid in, less every payout', () => {
  const s = summarizePoker([player('a', 7000), player('b', 3000), player('c', null)], [buyIn('1', 'a', 5000, 'app'), buyIn('2', 'b', 5000, 'owed'), buyIn('3', 'c', 9000, 'cash'), buyIn('4', 'c', 1000, 'owed')]);
  // B's cash-out all went to what they owed, and nothing on credit was ever in the bank.
  expect(bankHolding(s)).toMatchObject({ inCents: 14000, cents: 7000, paid: [{ playerId: 'a', cents: 7000 }] });
});
