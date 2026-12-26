import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert, Linking, Share } from 'react-native';

import { SessionScreen } from '../SessionScreen';
import { payDebt, type Debt } from '../../../api/debts';
import { testDebt } from '../../debts/testDebt';
import { endSession, transferSessionOwner } from '../../../api/sessions';

const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: () => mockBack(), push: (href: string) => mockPush(href) },
  // Draws the header buttons, so the share icon and the "..." menu can be pressed.
  Stack: { Screen: ({ options }: { options: { headerRight?: () => unknown } }) => options.headerRight?.() ?? null },
  useLocalSearchParams: () => ({ id: 's1' }),
  useFocusEffect: () => undefined,
}));
let mockDebts: Debt[] = [];
jest.mock('../../../api/debts', () => ({ listDebts: () => Promise.resolve(mockDebts), payDebt: jest.fn().mockResolvedValue(undefined) }));
jest.mock('../../../api/paymentAccounts', () => ({ getPaymentAccounts: jest.fn().mockResolvedValue({ venmo: 'bob-example', zelle: null }) }));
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
  setCohost: jest.fn().mockResolvedValue(undefined),
}));
let mockRole: string | null = 'member';
jest.mock('../SessionPhotos', () => ({ SessionPhotos: () => null }));
jest.mock('../../../api/groups', () => ({
  getMyGroupRole: () => Promise.resolve(mockRole),
  listGroupMembers: () =>
    Promise.resolve([
      { userId: 'u1', displayName: 'Alice', avatarUrl: null },
      { userId: 'u9', displayName: 'Nina', avatarUrl: null },
    ]),
}));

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
    gameData: { poker_cash: { buyIns: [] }, flips: [] },
    currency: 'USD',
    fallbackName: 'Friday',
    hostName: 'Alice',
    cohosts: [] as { userId: string; name: string }[],
    bankDifferenceNote: null as string | null,
    numbers: 'full',
    places: {},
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

test('End session opens the End session screen once the chips are all in', async () => {
  const d = sessionData('live');
  mockData = {
    ...d,
    players: d.players.map((p) => ({ ...p, cash_out_approved: true })),
    gameData: { ...d.gameData, poker_cash: { buyIns: [{ id: 'b1', session_id: 's1', player_id: 'p1', amount_cents: 4000, approved: true, created_at: '2026-12-13T00:00:00Z' }] } },
  };
  await render(<SessionScreen />);
  await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
  expect(mockPush).toHaveBeenCalledWith('/session/s1/end');
  expect(end).not.toHaveBeenCalled();
});

test('after it ends, players are asked how their night went', async () => {
  mockData = sessionData('ended');
  await render(<SessionScreen />);
  await fireEvent.press(screen.getByRole('button', { name: 'How did your night go? Add notes and photos' }));
  expect(mockPush).toHaveBeenCalledWith('/session/s1/wrap-up');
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
    expect(screen.getByText('Bob pays you')).toBeTruthy();
    expect(screen.getByText('$5.00')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Share who pays who' }));
    expect(shareSpy).toHaveBeenCalledWith({ message: 'Friday night: who pays who\nBob pays Alice $5.00' });
    shareSpy.mockRestore();
  });

  test('a group that hides numbers has no payments to show and no recap to share, just your debts', async () => {
    const d = sessionData('ended', results);
    Object.assign(d.session, { money_mode: 'settle', name: 'Friday night', tracks_debts: true });
    mockData = { ...d, numbers: 'own' };
    await render(<SessionScreen />);
    expect(screen.queryByText('Who pays who')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Share recap' })).toBeNull();
    expect(screen.getByRole('button', { name: 'What you owe and are owed' })).toBeTruthy();
  });

  describe('paying from the card', () => {
    const lost = results.map((r) => ({ ...r, result_cents: -r.result_cents }));
    const mine = (over: Partial<Debt> = {}) =>
      testDebt({
        kind: 'settle',
        debtorKey: 'u1',
        debtorUser: 'u1',
        debtorName: 'Alice',
        creditorKey: 'u2',
        creditorUser: 'u2',
        creditorName: 'Bob',
        amountCents: 500,
        leftCents: 500,
        mine: true,
        canClose: false,
        ...over,
      });
    const open = (r: unknown[]) => {
      const d = sessionData('ended', r);
      Object.assign(d.session, { money_mode: 'settle', name: 'Friday night', tracks_debts: true });
      mockData = d;
    };
    afterEach(() => {
      mockDebts = [];
    });

    test('your line opens Venmo filled in, and marks it paid only once you say so', async () => {
      open(lost);
      mockDebts = [mine()];
      const link = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
      await render(<SessionScreen />);
      expect(screen.getByText('You pay Bob')).toBeTruthy();
      await fireEvent.press(await screen.findByRole('button', { name: 'Pay Bob' }));
      await fireEvent.press(await screen.findByRole('button', { name: 'Pay $5.00 with Venmo' }));
      expect(link).toHaveBeenCalledWith(expect.stringContaining('recipients=bob-example&amount=5.00&note='));
      expect(payDebt).not.toHaveBeenCalled();
      await fireEvent.press(await screen.findByRole('button', { name: 'Yes, I paid' }));
      await waitFor(() => expect(payDebt).toHaveBeenCalledWith('d1', 500, 'app'));
      link.mockRestore();
    });

    test('what you owe from other games is included, and said', async () => {
      open(lost);
      mockDebts = [mine(), mine({ id: 'd0', sessionId: 's0', endedAt: '2026-12-01T05:00:00Z', amountCents: 2000, leftCents: 2000 })];
      await render(<SessionScreen />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Pay Bob' }));
      expect(await screen.findByText('Includes $20.00 you owe from other games')).toBeTruthy();
      expect(screen.getByText('$25.00')).toBeTruthy();
    });

    test('a payment waiting for a yes has no Pay button', async () => {
      open(lost);
      mockDebts = [mine({ payments: [{ batch: 'b1', cents: 500, method: 'app', confirmed: false, at: '2026-12-12T00:00:00Z' }] })];
      await render(<SessionScreen />);
      expect(await screen.findByText('Waiting for a yes')).toBeTruthy();
      expect(screen.queryByRole('button', { name: 'Pay Bob' })).toBeNull();
    });

    test('whoever is owed can go and confirm it', async () => {
      open(results);
      mockDebts = [
        mine({
          debtorKey: 'u2', debtorUser: 'u2', debtorName: 'Bob', creditorKey: 'u1', creditorUser: 'u1', creditorName: 'Alice', mine: false, canClose: true,
          payments: [{ batch: 'b1', cents: 500, method: 'app', confirmed: false, at: '2026-12-12T00:00:00Z' }],
        }),
      ];
      await render(<SessionScreen />);
      await fireEvent.press(await screen.findByRole('button', { name: 'Confirm Bob paid Alice' }));
      expect(mockPush).toHaveBeenCalledWith('/group/g1/debt?debtor=u2&creditor=u1');
    });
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
    if (ownerId === 'u3') d.hostName = 'Carol';
    // Alice (you) has cashed out; Bob has too; Carol is still playing.
    d.players = [player('p1', 'Alice', 2500), player('p2', 'Bob', 1500), player('p3', 'Carol', null)];
    return d;
  }

  test('an owner who cashed out is nudged, and can pick only players still playing', async () => {
    mockData = liveData('u1');
    await render(<SessionScreen />);
    expect(screen.getByText(/You've cashed out/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Hand over to someone else' }));
    const [opts, choose] = sheetSpy.mock.calls[sheetSpy.mock.calls.length - 1] as [{ options: string[] }, (i: number) => void];
    expect(opts.options).toEqual(['Carol', 'Cancel']);
    choose(0);
    await waitFor(() => expect(transferSessionOwner).toHaveBeenCalledWith('s1', 'u3'));
    // The host's is on the Host tab, so it isn't in the menu as well.
    expect(await menuOptions()).not.toContain('Hand over session');
  });

  test('a co-host can take over without playing', async () => {
    mockData = { ...liveData('u1'), cohosts: [{ userId: 'u9', name: 'Nina' }] };
    await render(<SessionScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Hand over to someone else' }));
    const [opts, choose] = sheetSpy.mock.calls[sheetSpy.mock.calls.length - 1] as [{ options: string[] }, (i: number) => void];
    expect(opts.options).toEqual(['Nina', 'Carol', 'Cancel']);
    choose(0);
    await waitFor(() => expect(transfer).toHaveBeenCalledWith('s1', 'u9'));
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

describe('co-hosts and hosting without playing', () => {
  test('the host adds a co-host from the Host tab', async () => {
    const { setCohost } = jest.requireMock('../../../api/sessions') as { setCohost: jest.Mock };
    mockData = sessionData('live');
    await render(<SessionScreen />);
    await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Co-hosts, None' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Make Nina a co-host' }));
    await waitFor(() => expect(setCohost).toHaveBeenCalledWith('s1', 'u9', true));
    expect(screen.queryByRole('button', { name: 'Make Alice a co-host' })).toBeNull(); // the host
  });

  test('a co-host gets the Host tab, but not Hand over or End session', async () => {
    const d = sessionData('live');
    d.session.owner_id = 'u2';
    mockRole = 'member';
    mockData = { ...d, hostName: 'Bob', cohosts: [{ userId: 'u1', name: 'Alice' }] };
    await render(<SessionScreen />);
    expect(screen.getByText(/hosted by Bob, co-hosted by you/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
    expect(screen.getByRole('button', { name: 'Count final chips' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'End session' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Co-hosts/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Hand over to someone else' })).toBeNull();
  });

  test('a session nobody sat down at is cancelled, not ended', async () => {
    const { deleteSession } = jest.requireMock('../../../api/sessions') as { deleteSession: jest.Mock };
    mockData = { ...sessionData('live'), players: [] };
    await render(<SessionScreen />);
    expect(screen.getByRole('button', { name: 'Take a seat' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'End session' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel session' }));
    pressAlertButton('Cancel session');
    await waitFor(() => expect(deleteSession).toHaveBeenCalledWith('s1'));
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
