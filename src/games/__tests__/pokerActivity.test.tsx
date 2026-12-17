import { fireEvent, render, screen } from '@testing-library/react-native';

import type { BuyIn, SessionPlayer } from '../../api/types';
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
  expect(events.map((e) => [e.player.display_name, e.kind, e.amountCents, e.pending])).toEqual([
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
