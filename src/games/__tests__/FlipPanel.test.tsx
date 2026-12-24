import { fireEvent, render, screen } from '@testing-library/react-native';

import type { SessionPlayer } from '../../api/types';
import { FlipPanel } from '../flips/FlipPanel';
import type { SessionView } from '../types';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (p: string) => mockPush(p) } }));
jest.mock('../../lib/supabase', () => ({ supabase: {} }));

const seat = (id: string, name: string) =>
  ({ id, session_id: 's1', user_id: `u-${id}`, display_name: name, is_live: false }) as unknown as SessionPlayer;
const players = [seat('p1', 'Bob'), seat('p2', 'Carol'), seat('p3', 'Dan')];

function view(extra: Partial<SessionView> = {}): SessionView {
  return {
    session: { id: 's1', group_id: 'g1', status: 'ended', created_by: 'u-p1' } as SessionView['session'],
    players,
    gameData: { flips: { session_id: 's1', price_cents: 2000, winner_id: 'p2' } },
    currency: 'USD',
    me: players[0],
    isOwner: true,
    myUserId: 'u-p1',
    groupRole: 'member',
    refresh: jest.fn().mockResolvedValue(undefined),
    ...extra,
  };
}

beforeEach(() => mockPush.mockReset());

test('shows the price, the pot, the winner and everyone\'s result', async () => {
  await render(<FlipPanel {...view()} />);
  expect(screen.getByText('$20.00 each · 3 players · pot $60.00')).toBeTruthy();
  expect(screen.getByText('Carol won the pot')).toBeTruthy();
  expect(screen.getByText('+$40.00')).toBeTruthy();
  expect(screen.getAllByText('-$20.00')).toHaveLength(2);
});

test('whoever logged it can edit it', async () => {
  await render(<FlipPanel {...view()} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Edit flip' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/log/flips?session=s1');
});

test('other members cannot edit it, but group admins can', async () => {
  const other = { me: players[1], myUserId: 'u-p2', isOwner: false };
  const { unmount } = await render(<FlipPanel {...view(other)} />);
  expect(screen.queryByRole('button', { name: 'Edit flip' })).toBeNull();
  await unmount();
  await render(<FlipPanel {...view({ ...other, groupRole: 'admin' })} />);
  expect(screen.getByRole('button', { name: 'Edit flip' })).toBeTruthy();
});

test("a group that keeps numbers private shows who played and your own result, not the price", async () => {
  await render(<FlipPanel {...view({ gameData: { flips: null }, numbers: 'ranks', places: { p1: 2, p2: 1, p3: 2 }, myResultCents: -2000, isOwner: false, myUserId: 'u-x' })} />);
  expect(screen.getByText('Carol')).toBeTruthy();
  expect(screen.getAllByText('Winner')).toHaveLength(1);
  expect(screen.getAllByText('-$20.00')).toHaveLength(1);
  expect(screen.queryByText(/pot|old flips/)).toBeNull();
});
