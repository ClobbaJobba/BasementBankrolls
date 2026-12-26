import { fireEvent, render, screen } from '@testing-library/react-native';

import type { BuyIn, PokerEdit, SessionPlayer } from '../../api/types';
import { ActivityLog } from '../poker_cash/ActivityLog';
import { activityTime, pokerActivity } from '../poker_cash/activity';

const seat = (id: string, name: string, cash: number | null = null, at: string | null = null, approved = true) =>
  ({
    id,
    session_id: 's1',
    user_id: `u-${id}`,
    display_name: name,
    cash_out_cents: cash,
    cash_out_at: at,
    cash_out_approved: approved,
    is_live: cash === null,
    created_at: '2026-12-13T20:00:00Z',
  }) as unknown as SessionPlayer;

const buyIn = (id: string, player: string, cents: number, at: string, approved = true) =>
  ({ id, session_id: 's1', player_id: player, amount_cents: cents, approved, created_at: at }) as unknown as BuyIn;

test('first buy-in is a buy-in, later ones rebuys, cash-outs included, newest first', () => {
  const players = [seat('p1', 'Alice', 9000, '2026-12-13T23:00:00Z'), seat('p2', 'Bob')];
  const buyIns = [
    buyIn('b3', 'p1', 5000, '2026-12-13T21:30:00Z', false),
    buyIn('b1', 'p1', 5000, '2026-12-13T20:05:00Z'),
    buyIn('b2', 'p2', 10000, '2026-12-13T20:10:00Z'),
  ];
  const events = pokerActivity(players, buyIns);
  expect(events.map((e) => [e.player?.display_name, e.kind, e.amountCents, e.pending])).toEqual([
    ['Alice', 'cash_out', 9000, false],
    ['Alice', 'rebuy', 5000, true],
    ['Bob', 'buy_in', 10000, false],
    ['Alice', 'buy_in', 5000, false],
  ]);
});

test('a cash-out with no time goes last', () => {
  const players = [seat('p1', 'Alice', 9000, null)];
  const events = pokerActivity(players, [buyIn('b1', 'p1', 5000, '2026-12-13T20:05:00Z')]);
  expect(events.map((e) => e.kind)).toEqual(['buy_in', 'cash_out']);
  expect(events[1].at).toBeNull();
});

test('times show the date only once the session has run past its first day', () => {
  expect(activityTime('2026-12-13T21:42:00Z', '2026-12-13T20:00:00Z', 'UTC')).toBe('9:42 PM');
  expect(activityTime('2026-12-14T00:15:00Z', '2026-12-13T20:00:00Z', 'UTC')).toBe('Dec 14, 12:15 AM');
});

test('the log shows the latest five, then everything on Show all', async () => {
  const players = [seat('p1', 'Alice'), seat('p2', 'Bob')];
  const buyIns = Array.from({ length: 7 }, (_, i) =>
    buyIn(`b${i}`, i % 2 ? 'p2' : 'p1', 1000, `2026-12-13T20:0${i}:00Z`),
  );
  await render(<ActivityLog players={players} buyIns={buyIns} currency="USD" startedAt="2026-12-13T20:00:00Z" myPlayerId="p1" />);
  expect(screen.getByText('Activity')).toBeTruthy();
  expect(screen.getAllByText(/rebought|bought in/)).toHaveLength(5);
  await fireEvent.press(screen.getByRole('button', { name: 'Show all 7' }));
  expect(screen.getAllByText(/rebought|bought in/)).toHaveLength(7);
  expect(screen.getAllByText('You').length).toBeGreaterThan(0);
});

test('nothing to show, no section', async () => {
  await render(<ActivityLog players={[seat('p1', 'Alice')]} buyIns={[]} currency="USD" startedAt="2026-12-13T20:00:00Z" />);
  expect(screen.queryByText('Activity')).toBeNull();
});

test('corrections are in the history: what changed, from what, and who did it', async () => {
  const edit = (id: string, kind: string, player: string | null, old: number | null, next: number | null, at: string) =>
    ({ id, session_id: 's1', player_id: player, kind, old_cents: old, new_cents: next, edited_by: 'u9', edited_by_name: 'Sam', created_at: at }) as PokerEdit;
  const edits = [
    edit('e1', 'buy_in_removed', 'p1', 5000, null, '2026-12-13T21:00:00Z'),
    edit('e2', 'cash_out_changed', 'p1', 8000, 6000, '2026-12-13T23:00:00Z'),
    edit('e3', 'ended_with_difference', null, null, -500, '2026-12-13T23:30:00Z'),
  ];
  const players = [{ ...seat('p1', 'Alice', 6000, '2026-12-13T22:00:00Z'), approver: { display_name: 'Nina' } }];
  await render(<ActivityLog players={players} buyIns={[]} edits={edits} currency="USD" startedAt="2026-12-13T20:00:00Z" full />);
  expect(screen.getByLabelText('Alice had a buy-in removed $50.00. Removed by Sam')).toBeTruthy();
  expect(screen.getByLabelText('Alice had a cash-out changed from $80.00 to $60.00. Changed by Sam')).toBeTruthy();
  expect(screen.getByLabelText('Sam ended the session -$5.00. Cash-outs were $5.00 less than the buy-ins. No results were changed.')).toBeTruthy();
  expect(screen.getByText('Approved by Nina')).toBeTruthy();
});

test('an undone entry keeps its line: who approved it, then who undid it', async () => {
  const undone = (id: string, kind: string, over: Partial<PokerEdit>) =>
    ({ id, session_id: 's1', player_id: 'p1', kind, old_cents: 5000, new_cents: null, edited_by: 'u9', edited_by_name: 'Sam', created_at: '2026-12-13T23:00:00Z', was_approved: true, approved_by_name: 'Nina', ...over }) as PokerEdit;
  const edits = [
    undone('e1', 'buy_in_removed', { entered_at: '2026-12-13T20:05:00Z' }),
    undone('e2', 'cash_out_undone', { entered_at: '2026-12-13T22:00:00Z' }),
    undone('e3', 'buy_in_removed', { entered_at: '2026-12-13T21:00:00Z', was_approved: false, approved_by_name: null }),
  ];
  const undo = jest.fn();
  await render(
    <ActivityLog players={[seat('p1', 'Alice')]} buyIns={[buyIn('b1', 'p1', 2000, '2026-12-13T20:10:00Z')]} edits={edits} currency="USD" startedAt="2026-12-13T20:00:00Z" undoOf={() => undo} full />,
  );
  expect(screen.getByLabelText('Alice bought in $50.00. Approved by Nina. Undone by Sam')).toBeTruthy();
  expect(screen.getByLabelText('Alice cashed out $50.00. Approved by Nina. Undone by Sam')).toBeTruthy();
  expect(screen.getByLabelText('Alice rebought $50.00. Declined by Sam')).toBeTruthy();
  // The one that still counts is their first buy-in, and the only one to undo.
  await fireEvent.press(screen.getByRole('button', { name: 'Alice bought in $20.00' }));
  expect(undo).toHaveBeenCalledTimes(1);
  expect(screen.getAllByRole('button')).toHaveLength(1);
});

test('the bank and the host changing hands are in the activity', async () => {
  const change = (id: string, kind: string, to: string, toUser: string, at: string) =>
    ({ id, session_id: 's1', player_id: null, kind, edited_by: toUser, edited_by_name: to, from_name: 'Lucas', to_name: to, to_user: toUser, created_at: at }) as PokerEdit;
  const edits = [change('e1', 'bank_changed', 'Alice', 'u-p1', '2026-12-13T22:00:00Z'), change('e2', 'host_changed', 'Bob', 'u-p2', '2026-12-13T23:00:00Z')];
  await render(<ActivityLog players={[seat('p1', 'Alice'), seat('p2', 'Bob')]} buyIns={[]} edits={edits} currency="USD" startedAt="2026-12-13T20:00:00Z" myPlayerId="p1" full />);
  expect(screen.getByLabelText('You became the bank. Took over from Lucas')).toBeTruthy();
  expect(screen.getByLabelText('Bob became the host. Took over from Lucas')).toBeTruthy();
  expect(screen.queryByText(/\$/)).toBeNull();
});
