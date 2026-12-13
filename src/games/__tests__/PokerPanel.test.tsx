import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { SessionPlayer } from '../../api/types';
import { approveBuyIns, approveCashOut, removeBuyIn } from '../poker_cash/api';
import { PokerPanel } from '../poker_cash/PokerPanel';
import type { SessionView } from '../types';

jest.mock('../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../poker_cash/api', () => ({
  approveCashOut: jest.fn().mockResolvedValue({}),
  approveBuyIns: jest.fn().mockResolvedValue(1),
  addBuyIn: jest.fn(),
  removeBuyIn: jest.fn(),
  setCashOut: jest.fn(),
}));

const seat = (id: string, name: string, cash: number | null, approved: boolean) =>
  ({
    id,
    session_id: 's1',
    user_id: `u-${id}`,
    display_name: name,
    cash_out_cents: cash,
    cash_out_approved: approved,
    is_live: cash === null,
    created_at: '2026-12-13T00:00:00Z',
  }) as unknown as SessionPlayer;

const buyIn = (id: string, player: string, cents: number, approved: boolean) => ({
  id,
  session_id: 's1',
  player_id: player,
  amount_cents: cents,
  approved,
  created_at: '2026-12-13T00:00:00Z',
});

function view(isOwner: boolean, meId: string, carolApproved = false, buyIns: unknown[] = []): SessionView {
  const players = [seat('p1', 'Alice', null, false), seat('p2', 'Carol', 3000, carolApproved)];
  return {
    session: { id: 's1', status: 'live', settings: {} } as SessionView['session'],
    players,
    gameData: { poker_cash: buyIns },
    currency: 'USD',
    me: players.find((p) => p.id === meId) ?? null,
    isOwner,
    refresh: jest.fn().mockResolvedValue(undefined),
  };
}

test('cash-outs are called cash-outs, not chip stacks', async () => {
  await render(<PokerPanel {...view(true, 'p1')} />);
  expect(screen.getByText(/cashed out \$30\.00/)).toBeTruthy();
  expect(screen.getAllByRole('button', { name: 'Cash out' }).length).toBeGreaterThan(0);
  expect(screen.queryByText(/chip stack/i)).toBeNull();
});

test('the host approves a cash-out a player submitted', async () => {
  await render(<PokerPanel {...view(true, 'p1')} />);
  expect(screen.getByText('Check and approve this cash-out.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Approve cash-out' }));
  await waitFor(() => expect(approveCashOut).toHaveBeenCalledWith('p2'));
});

test('the player sees their cash-out waiting for the host, with no Approve button', async () => {
  await render(<PokerPanel {...view(false, 'p2')} />);
  expect(screen.getByText('Cash-out waiting for the host to approve.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Approve cash-out' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Change cash-out' })).toBeTruthy();
});

test('once the host approves a cash-out, the player can no longer change it', async () => {
  await render(<PokerPanel {...view(false, 'p2', true)} />);
  expect(screen.queryByRole('button', { name: 'Change cash-out' })).toBeNull();
});

test('the host approves a player\'s pending buy-ins', async () => {
  await render(<PokerPanel {...view(true, 'p1', true, [buyIn('b1', 'p1', 2000, true), buyIn('b2', 'p2', 1000, false)])} />);
  expect(screen.getByText('$10.00 in buy-ins to approve.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Approve buy-ins' }));
  await waitFor(() => expect(approveBuyIns).toHaveBeenCalledWith('p2'));
});

test('a player can undo their own pending buy-in but not an approved one', async () => {
  await render(<PokerPanel {...view(false, 'p2', false, [buyIn('b2', 'p2', 1000, false)])} />);
  expect(screen.getByText('$10.00 in buy-ins waiting for the host to approve.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Undo buy-in' })).toBeTruthy();
  await render(<PokerPanel {...view(false, 'p2', false, [buyIn('b2', 'p2', 1000, true)])} />);
  expect(screen.queryByRole('button', { name: 'Undo buy-in' })).toBeNull();
  expect(removeBuyIn).not.toHaveBeenCalled();
});
