import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert, Share } from 'react-native';

import { SessionScreen } from '../SessionScreen';
import { endSession, transferSessionOwner } from '../../../api/sessions';
import { ApiError } from '../../../api/rpc';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: () => mockBack() },
  // Draws the header buttons, so the share icon and the "..." menu can be pressed.
  Stack: { Screen: ({ options }: { options: { headerRight?: () => unknown } }) => options.headerRight?.() ?? null },
  useLocalSearchParams: () => ({ id: 's1' }),
}));
jest.mock('../../../api/photos', () => ({ removePhotoFiles: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'u1' } }) }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/sessions', () => ({
  ...jest.requireActual('../../../api/sessions'),
  endSession: jest.fn(),
  joinSession: jest.fn(),
  transferSessionOwner: jest.fn(),
  setMyLog: jest.fn().mockResolvedValue(undefined),
  renameSession: jest.fn(),
  deleteSession: jest.fn().mockResolvedValue([]),
}));
let mockRole: string | null = 'member';
jest.mock('../SessionPhotos', () => ({ SessionPhotos: () => null }));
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

let promptSpy: jest.SpyInstance;
beforeEach(() => {
  promptSpy = jest.spyOn(Alert, 'prompt').mockImplementation(() => undefined);
});
afterEach(() => promptSpy.mockRestore());

/** Types this into the most recent prompt and presses the button with this text. */
function answerPrompt(text: string, value: string) {
  const buttons = promptSpy.mock.calls[promptSpy.mock.calls.length - 1][2] as { text: string; onPress?: (v: string) => void }[];
  buttons.find((b) => b.text === text)?.onPress?.(value);
}

/** The labels in the header's "..." menu, or [] when there's no menu. */
async function menuOptions(): Promise<string[]> {
  const button = screen.queryByRole('button', { name: 'Session options' });
  if (!button) return [];
  const spy = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  await fireEvent.press(button);
  const [opts] = spy.mock.calls[spy.mock.calls.length - 1];
  spy.mockRestore();
  return opts.options.slice(0, -1);
}

/** Picks this item from the header's "..." menu. */
async function pickFromMenu(label: string) {
  const spy = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions');
  const before = spy.mock.calls.length;
  spy.mockImplementation(() => undefined);
  await fireEvent.press(await screen.findByRole('button', { name: 'Session options' }));
  const [opts, choose] = spy.mock.calls[before] as [{ options: string[] }, (i: number) => void];
  const index = opts.options.indexOf(label);
  if (index < 0) throw new Error(`No "${label}" in the menu: ${opts.options.join(', ')}`);
  choose(index);
}

/** Presses the button with this text on the most recent Alert. */
function pressAlertButton(text: string) {
  const buttons = alertSpy.mock.calls[alertSpy.mock.calls.length - 1][2] as { text: string; onPress?: () => void }[];
  buttons.find((b) => b.text === text)?.onPress?.();
}

test('the owner names the session to end it', async () => {
  const { renameSession } = jest.requireMock('../../../api/sessions') as { renameSession: jest.Mock };
  renameSession.mockResolvedValue({});
  mockData = sessionData('live');
  end.mockResolvedValue({});
  await render(<SessionScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
  expect(promptSpy.mock.calls[0][0]).toBe('Name this session to end it');
  answerPrompt('End session', '  Big Friday ');
  await waitFor(() => expect(end).toHaveBeenCalledWith('s1'));
  expect(renameSession).toHaveBeenCalledWith('s1', 'Big Friday');
  expect(mockRefresh).toHaveBeenCalled();
});

test('a session cannot end without a name', async () => {
  mockData = sessionData('live');
  await render(<SessionScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
  answerPrompt('End session', '   ');
  expect(promptSpy).toHaveBeenCalledTimes(2);
  expect(promptSpy.mock.calls[1][1]).toBe('Give the session a name first.');
  expect(end).not.toHaveBeenCalled();
});

test('a ledger mismatch blocks ending, with no way to end anyway', async () => {
  mockData = sessionData('live');
  end.mockRejectedValueOnce(new ApiError('ledger_mismatch', 'ledger_mismatch', '-500'));
  await render(<SessionScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
  answerPrompt('End session', 'Friday');
  await waitFor(() =>
    expect(alertSpy).toHaveBeenLastCalledWith("Can't end the session yet", expect.stringContaining('$5.00 less than the buy-ins')),
  );
  expect(end).toHaveBeenCalledTimes(1);
});

test('an ended session shows only its own buy-ins and cash-outs, with no leaderboard', async () => {
  mockData = sessionData('ended', [
    { session_id: 's1', player_id: 'p2', game_kind: 'poker_cash', result_cents: -500 },
    { session_id: 's1', player_id: 'p1', game_kind: 'poker_cash', result_cents: 500 },
  ]);
  await render(<SessionScreen />);
  expect(screen.queryByText('Results')).toBeNull();
  expect(screen.getByText(/cashed out \$25\.00/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'End session' })).toBeNull();
});

describe('settle up after (no bank)', () => {
  const results = [
    { session_id: 's1', player_id: 'p2', game_kind: 'poker_cash', result_cents: -500 },
    { session_id: 's1', player_id: 'p1', game_kind: 'poker_cash', result_cents: 500 },
  ];

  test('an ended settle-up session shows who pays who, and shares it as text', async () => {
    const d = sessionData('ended', results);
    (d.session as Record<string, unknown>).money_mode = 'settle';
    (d.session as Record<string, unknown>).name = 'Friday night';
    mockData = d;
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await render(<SessionScreen />);
    expect(screen.getByText('Who pays who')).toBeTruthy();
    expect(screen.getByText('Bob pays Alice')).toBeTruthy();
    expect(screen.getByText('$5.00')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Share who pays who' }));
    expect(shareSpy).toHaveBeenCalledWith({ message: 'Friday night: who pays who\nBob pays Alice $5.00' });
    shareSpy.mockRestore();
  });

  test('a live settle-up session says so under the stakes', async () => {
    const d = sessionData('live');
    (d.session as Record<string, unknown>).money_mode = 'settle';
    mockData = d;
    await render(<SessionScreen />);
    expect(screen.getByText(/Settle up/)).toBeTruthy();
    expect(screen.queryByText('Who pays who')).toBeNull();
  });

  test('a bank session shows no payments', async () => {
    const d = sessionData('ended', results);
    (d.session as Record<string, unknown>).money_mode = 'bank';
    mockData = d;
    await render(<SessionScreen />);
    expect(screen.queryByText('Who pays who')).toBeNull();
  });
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
    await fireEvent.press(screen.getByRole('button', { name: 'Session options' }));
    const [menu, pick] = sheetSpy.mock.calls[0] as [{ options: string[] }, (i: number) => void];
    pick(menu.options.indexOf('Hand over session'));
    const [opts, choose] = sheetSpy.mock.calls[1] as [{ options: string[] }, (i: number) => void];
    expect(opts.options).toEqual(['Carol', 'Cancel']);
    choose(0);
    await waitFor(() => expect(transferSessionOwner).toHaveBeenCalledWith('s1', 'u3'));
  });

  test('a group admin who is not running it can take over', async () => {
    mockData = liveData('u3');
    mockRole = 'admin';
    await render(<SessionScreen />);
    await waitFor(async () => expect(await menuOptions()).toContain('Hand over session'));
    expect(screen.getByText(/hosted by Carol/)).toBeTruthy();
  });

  test('a plain member who is not running it sees no handover button', async () => {
    mockData = liveData('u3');
    mockRole = 'member';
    await render(<SessionScreen />);
    await waitFor(() => expect(screen.getByText(/hosted by Carol/)).toBeTruthy());
    expect(await menuOptions()).not.toContain('Hand over session');
  });
});

describe('your log and photos', () => {
  // They're written on the cash-out screen (Your night), never on the session page.
  test('are not on the page after you cash out', async () => {
    mockData = sessionData('live'); // Alice (you) has cashed out
    await render(<SessionScreen />);
    expect(screen.queryByLabelText('Your log')).toBeNull();
    expect(screen.queryByRole('button', { name: /Add a photo/ })).toBeNull();
  });

  test('are not on the page after the session ends, even for the host', async () => {
    mockData = sessionData('ended');
    await render(<SessionScreen />);
    expect(screen.queryByLabelText('Your log')).toBeNull();
    expect(screen.queryByRole('button', { name: /Add a photo/ })).toBeNull();
  });

  test('are hidden while you are still playing', async () => {
    const d = sessionData('live');
    d.players[0] = player('p1', 'Alice', null); // still playing
    mockData = d;
    await render(<SessionScreen />);
    expect(screen.queryByLabelText('Your log')).toBeNull();
  });
});

describe('deleting a session', () => {
  test('the person who made it can delete it, which removes it and goes back', async () => {
    const { deleteSession } = jest.requireMock('../../../api/sessions') as { deleteSession: jest.Mock };
    const d = sessionData('ended');
    (d.session as Record<string, unknown>).created_by = 'u1';
    mockData = d;
    mockRole = 'member';
    await render(<SessionScreen />);
    await pickFromMenu('Delete session');
    pressAlertButton('Delete session');
    await waitFor(() => expect(deleteSession).toHaveBeenCalledWith('s1'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  test('a member who did not make it cannot', async () => {
    const d = sessionData('ended');
    (d.session as Record<string, unknown>).created_by = 'someone-else';
    mockData = d;
    mockRole = 'member';
    await render(<SessionScreen />);
    await waitFor(async () => expect(await menuOptions()).not.toContain('Delete session'));
  });

  test('nobody can delete a session while it is live', async () => {
    const d = sessionData('live');
    (d.session as Record<string, unknown>).created_by = 'u1';
    mockData = d;
    mockRole = 'owner';
    await render(<SessionScreen />);
    await waitFor(async () => expect(await menuOptions()).not.toContain('Delete session'));
  });

  test('the group owner can delete anyone\'s session', async () => {
    const d = sessionData('ended');
    (d.session as Record<string, unknown>).created_by = 'someone-else';
    mockData = d;
    mockRole = 'owner';
    await render(<SessionScreen />);
    await waitFor(async () => expect(await menuOptions()).toContain('Delete session'));
  });

  /** A flip: an ended flips session. Old flips sessions from before flips were logs have no flip log. */
  function flipData(flipLog: unknown) {
    const d = sessionData('ended');
    Object.assign(d.session as Record<string, unknown>, { game_kind: 'flips', created_by: 'someone-else', ended_at: '2026-12-13T00:00:00Z' });
    d.gameData = { flips: flipLog } as never;
    return d;
  }

  test('a group admin can delete a flip, which is called a flip', async () => {
    const { deleteSession } = jest.requireMock('../../../api/sessions') as { deleteSession: jest.Mock };
    deleteSession.mockClear();
    mockData = flipData({ session_id: 's1', price_cents: 500, winner_id: 'p1' });
    mockRole = 'admin';
    await render(<SessionScreen />);
    await waitFor(async () => expect(await menuOptions()).toContain('Delete flip'));
    await pickFromMenu('Delete flip');
    pressAlertButton('Delete flip');
    await waitFor(() => expect(deleteSession).toHaveBeenCalledWith('s1'));
  });

  test('an old flips session (from before flips were logs) can be deleted too', async () => {
    mockData = flipData(null);
    mockRole = 'owner';
    await render(<SessionScreen />);
    await waitFor(async () => expect(await menuOptions()).toContain('Delete flip'));
  });

  test('a group admin still cannot delete someone else\'s poker session', async () => {
    const d = sessionData('ended');
    (d.session as Record<string, unknown>).created_by = 'someone-else';
    mockData = d;
    mockRole = 'admin';
    await render(<SessionScreen />);
    await waitFor(async () => expect(await menuOptions()).not.toContain('Delete session'));
  });
});
