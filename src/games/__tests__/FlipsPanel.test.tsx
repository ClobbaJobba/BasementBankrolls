import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import type { SessionPlayer } from '../../api/types';
import { leaveSession } from '../flips/api';
import { FlipsPanel } from '../flips/FlipsPanel';
import type { SessionView } from '../types';

jest.mock('../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../flips/api', () => ({ leaveSession: jest.fn().mockResolvedValue(undefined), recordFlip: jest.fn(), deleteFlip: jest.fn() }));

const seat = (id: string, name: string) =>
  ({ id, session_id: 's1', user_id: `u-${id}`, display_name: name, cash_out_cents: null, is_live: true }) as unknown as SessionPlayer;

test('players see everyone\'s flips total and can leave the session', async () => {
  const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const players = [seat('p1', 'Bob'), seat('p2', 'Carol')];
  const view: SessionView = {
    session: { id: 's1', status: 'live' } as SessionView['session'],
    players,
    gameData: { flips: [{ id: 'f1', player_a_id: 'p1', player_b_id: 'p2', winner_id: 'p2', amount_cents: 500 }] },
    currency: 'USD',
    me: players[0],
    isOwner: false,
    refresh: jest.fn().mockResolvedValue(undefined),
  };
  await render(<FlipsPanel {...view} />);
  expect(screen.getByText('-$5.00')).toBeTruthy();
  expect(screen.getByText('+$5.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Leave session' }));
  const buttons = alertSpy.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === 'Leave')?.onPress?.();
  await waitFor(() => expect(leaveSession).toHaveBeenCalledWith('s1'));
  alertSpy.mockRestore();
});
