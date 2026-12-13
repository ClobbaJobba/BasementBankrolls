import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert } from 'react-native';

import { SessionScreen } from '../SessionScreen';
import { endSession, setGroupLog, setMyLog, transferSessionOwner } from '../../../api/sessions';
import { ApiError } from '../../../api/rpc';

jest.mock('expo-router', () => ({ Stack: { Screen: () => null }, useLocalSearchParams: () => ({ id: 's1' }) }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'u1' } }) }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/sessions', () => ({
  ...jest.requireActual('../../../api/sessions'),
  endSession: jest.fn(),
  joinSession: jest.fn(),
  transferSessionOwner: jest.fn(),
  setGroupLog: jest.fn().mockResolvedValue(undefined),
  setMyLog: jest.fn().mockResolvedValue(undefined),
  renameSession: jest.fn(),
}));
let mockRole: string | null = 'member';
jest.mock('../../../api/groups', () => ({ getMyGroupRole: () => Promise.resolve(mockRole) }));

const mockRefresh = jest.fn().mockResolvedValue(undefined);
let mockData: unknown;
jest.mock('../useLiveSession', () => ({
  useLiveSession: () => ({ data: mockData, error: null, elapsed: '1:05', refresh: mockRefresh }),
}));

const player = (id: string, name: string, cash: number | null) => ({
  id,
  session_id: 's1',
  user_id: id === 'p1' ? 'u1' : id === 'p2' ? 'u2' : 'u3',
  display_name: name,
  cash_out_cents: cash,
  is_live: cash === null,
  created_at: '2026-12-13T00:00:00Z',
});

function sessionData(status: 'live' | 'ended', results: unknown[] = []) {
  return {
    session: { id: 's1', group_id: 'g1', owner_id: 'u1', status, game_kind: 'poker_cash', settings: {}, started_at: '2026-12-13T00:00:00Z' },
    players: [player('p1', 'Alice', 2500), player('p2', 'Bob', 1500)],
    gameData: { poker_cash: [], flips: [] },
    currency: 'USD',
    fallbackName: 'Friday',
    results,
  };
}

const end = endSession as jest.Mock;
let alertSpy: jest.SpyInstance;

beforeEach(() => {
  end.mockReset();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => alertSpy.mockRestore());

/** Presses the button with this text on the most recent Alert. */
function pressAlertButton(text: string) {
  const buttons = alertSpy.mock.calls[alertSpy.mock.calls.length - 1][2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === text)?.onPress?.();
}

test('the owner ends a session after confirming', async () => {
  mockData = sessionData('live');
  end.mockResolvedValue({});
  await render(<SessionScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
  pressAlertButton('End session');
  await waitFor(() => expect(end).toHaveBeenCalledWith('s1', false));
  expect(mockRefresh).toHaveBeenCalled();
});

test('a ledger mismatch asks before ending anyway', async () => {
  mockData = sessionData('live');
  end.mockRejectedValueOnce(new ApiError('ledger_mismatch', 'ledger_mismatch', '-500')).mockResolvedValueOnce({});
  await render(<SessionScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
  pressAlertButton('End session');
  await waitFor(() => expect(alertSpy).toHaveBeenLastCalledWith("The numbers don't add up", expect.stringContaining('$5.00 less'), expect.anything()));
  pressAlertButton('End anyway');
  await waitFor(() => expect(end).toHaveBeenLastCalledWith('s1', true));
});

test('an ended session shows saved results, winners first', async () => {
  mockData = sessionData('ended', [
    { session_id: 's1', player_id: 'p2', game_kind: 'poker_cash', result_cents: -500 },
    { session_id: 's1', player_id: 'p1', game_kind: 'poker_cash', result_cents: 500 },
  ]);
  await render(<SessionScreen />);
  expect(screen.getByText('Results')).toBeTruthy();
  expect(screen.getAllByText('+$5.00').length).toBeGreaterThan(0);
  expect(screen.queryByRole('button', { name: 'End session' })).toBeNull();
});

describe('handing over a session', () => {
  const transfer = transferSessionOwner as jest.Mock;
  let sheetSpy: jest.SpyInstance;
  beforeEach(() => {
    transfer.mockReset().mockResolvedValue({});
    sheetSpy = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  });
  afterEach(() => sheetSpy.mockRestore());

  function liveData(ownerId: string) {
    const d = sessionData('live');
    d.session.owner_id = ownerId;
    // Alice (you) has cashed out; Bob has too; Carol is still playing.
    d.players = [player('p1', 'Alice', 2500), player('p2', 'Bob', 1500), player('p3', 'Carol', null)];
    return d;
  }

  test('an owner who cashed out is nudged, and can pick only players still playing', async () => {
    mockData = liveData('u1');
    await render(<SessionScreen />);
    expect(screen.getByText(/You've cashed out/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Hand over session' }));
    const [opts, choose] = sheetSpy.mock.calls[0] as [{ options: string[] }, (i: number) => void];
    expect(opts.options).toEqual(['Carol', 'Cancel']);
    choose(0);
    await waitFor(() => expect(transferSessionOwner).toHaveBeenCalledWith('s1', 'u3'));
  });

  test('a group admin who is not running it can take over', async () => {
    mockData = liveData('u3');
    mockRole = 'admin';
    await render(<SessionScreen />);
    expect(await screen.findByRole('button', { name: 'Hand over session' })).toBeTruthy();
    expect(screen.getByText('Run by Carol')).toBeTruthy();
  });

  test('a plain member who is not running it sees no handover button', async () => {
    mockData = liveData('u3');
    mockRole = 'member';
    await render(<SessionScreen />);
    await waitFor(() => expect(screen.getByText('Run by Carol')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Hand over session' })).toBeNull();
  });
});

test('the host writes the group log and everyone writes their own', async () => {
  mockData = sessionData('live');
  await render(<SessionScreen />);
  await fireEvent.changeText(screen.getByLabelText('Group log'), 'Big night');
  await fireEvent.press(screen.getAllByRole('button', { name: 'Save log' })[0]);
  await waitFor(() => expect(setGroupLog).toHaveBeenCalledWith('s1', 'Big night'));
  await fireEvent.changeText(screen.getByLabelText('Your log'), 'Ran hot');
  await fireEvent.press(screen.getAllByRole('button', { name: 'Save log' }).slice(-1)[0]);
  await waitFor(() => expect(setMyLog).toHaveBeenCalledWith('s1', 'Ran hot'));
});
