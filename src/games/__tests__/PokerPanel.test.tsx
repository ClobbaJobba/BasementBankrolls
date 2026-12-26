import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Alert, Linking, Modal, type ModalProps } from 'react-native';

import { getPaymentAccounts } from '../../api/paymentAccounts';
import type { SessionPlayer } from '../../api/types';
import { promptMoney } from '../../ui/promptMoney';
import { addBuyIn, approveBuyIns, answerBankChange, approveCashOut, cancelBankChange, changeBank, confirmBuyIns, removeBuyIn, undoCashOut, setBuyInPaidBy, setCashOut, setCashOutPaid, setCashOuts, setSessionPayments, takeFromPayout } from '../poker_cash/api';
import { PokerPanel } from '../poker_cash/PokerPanel';
import type { HostTools, SessionView } from '../types';

jest.mock('../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../api/paymentAccounts', () => ({ getPaymentAccounts: jest.fn().mockResolvedValue({ venmo: 'pat-example', zelle: null }) }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (path: string) => mockPush(path) } }));
jest.mock('../../ui/promptMoney', () => ({ promptMoney: jest.fn() }));
jest.mock('../poker_cash/api', () => ({
  approveCashOut: jest.fn().mockResolvedValue({}),
  approveBuyIns: jest.fn().mockResolvedValue(1),
  answerBankChange: jest.fn().mockResolvedValue(undefined),
  cancelBankChange: jest.fn().mockResolvedValue(undefined),
  changeBank: jest.fn().mockResolvedValue(undefined),
  confirmBuyIns: jest.fn().mockResolvedValue(undefined),
  addBuyIn: jest.fn(),
  removeBuyIn: jest.fn(),
  undoCashOut: jest.fn(),
  setCashOutPaid: jest.fn().mockResolvedValue(undefined),
  setSessionPayments: jest.fn().mockResolvedValue(undefined),
  takeFromPayout: jest.fn().mockResolvedValue(undefined),
  setBuyInPaidBy: jest.fn().mockResolvedValue(undefined),
  setCashOuts: jest.fn().mockResolvedValue(undefined),
  setCashOut: jest.fn().mockResolvedValue({}),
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
    gameData: { poker_cash: { buyIns } },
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

/** What the session screen hands the host. */
const hostTools = (extra: Partial<HostTools> = {}): HostTools => ({
  cohosts: { label: 'Co-hosts', value: 'None', onPress: jest.fn() },
  handOver: { label: 'Hand over to someone else', onPress: jest.fn() },
  onEnd: jest.fn(),
  ...extra,
});

/** Opens a player's "..." menu and picks the option that starts with this text. */
async function pickFromMenu(player: string, option: string) {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
  await fireEvent.press(screen.getByRole('button', { name: `Options for ${player}` }));
  const [opts, callback] = sheet.mock.calls[sheet.mock.calls.length - 1];
  const index = opts.options.findIndex((o) => o.startsWith(option));
  sheet.mockRestore();
  expect(index).toBeGreaterThanOrEqual(0);
  callback(index);
  return opts.options;
}

test('the host sees Buy in and Cash out only on their own row, and a menu for everyone else', async () => {
  await render(<PokerPanel {...view(true, 'p1')} />);
  expect(screen.getAllByRole('button', { name: 'Buy in' })).toHaveLength(1);
  expect(screen.getAllByRole('button', { name: 'Cash out' })).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Approve cash-out' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Options for Carol' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Options for Alice' })).toBeNull();
});

test('the host approves a cash-out a player submitted, from their menu', async () => {
  await render(<PokerPanel {...view(true, 'p1')} />);
  expect(screen.getByText('To approve: cash-out')).toBeTruthy();
  const options = await pickFromMenu('Carol', 'Approve cash-out');
  expect(options).toEqual(['Approve cash-out ($30.00)', 'Add buy-in', 'Edit cash-out', 'Cancel']);
  await waitFor(() => expect(approveCashOut).toHaveBeenCalledWith('p2'));
});

test('the player sees their cash-out waiting for the host, with no Approve button', async () => {
  await render(<PokerPanel {...view(false, 'p2')} />);
  expect(screen.getByText('Waiting for the host to approve: cash-out')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Options for Alice' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Approve cash-out' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Change cash-out' })).toBeTruthy();
});

test('once the host approves a cash-out, the player can no longer change it', async () => {
  await render(<PokerPanel {...view(false, 'p2', true)} />);
  expect(screen.queryByRole('button', { name: 'Change cash-out' })).toBeNull();
});

test('the host approves a player\'s pending buy-ins', async () => {
  await render(<PokerPanel {...view(true, 'p1', true, [buyIn('b1', 'p1', 2000, true), buyIn('b2', 'p2', 1000, false)])} />);
  expect(screen.getByText('To approve: $10.00 buy-in')).toBeTruthy();
  await pickFromMenu('Carol', 'Approve buy-ins');
  await waitFor(() => expect(confirmBuyIns).toHaveBeenCalledWith(['b2'], true));
});

test('a player undoes their own pending buy-in in Activity, but not an approved one', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<PokerPanel {...view(false, 'p2', false, [buyIn('b2', 'p2', 1000, false)])} />);
  expect(screen.getByText('Waiting for the host to approve: $10.00 buy-in and cash-out')).toBeTruthy();
  expect(screen.queryByText(/Undo/)).toBeNull();
  await fireEvent.press(screen.getByRole('tab', { name: 'Activity' }));
  await fireEvent.press(screen.getByRole('button', { name: /You bought in \$10.00/ }));
  expect(alert.mock.calls[0][0]).toBe('Undo your $10.00 buy-in?');
  const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
  await act(async () => buttons.find((b) => b.text === 'Undo')?.onPress?.());
  expect(removeBuyIn).toHaveBeenCalledWith('b2');
  await render(<PokerPanel {...view(false, 'p2', false, [buyIn('b2', 'p2', 1000, true)])} />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Activity' }));
  expect(screen.queryByRole('button', { name: /You bought in/ })).toBeNull();
  alert.mockRestore();
});

test('the host undoes any buy-in or cash-out in Activity, not from the seat', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<PokerPanel {...view(true, 'p1', true, [buyIn('b1', 'p2', 1000, true), buyIn('b2', 'p2', 2000, true)])} />);
  await fireEvent.press(screen.getByRole('tab', { name: 'Activity' }));
  await fireEvent.press(screen.getByRole('button', { name: /Carol bought in \$10.00/ }));
  await fireEvent.press(screen.getByRole('button', { name: /Carol cashed out/ }));
  const undo = (i: number) => (alert.mock.calls[i][2] as { text: string; onPress?: () => void }[]).find((b) => b.text === 'Undo');
  await act(async () => undo(0)?.onPress?.());
  expect(removeBuyIn).toHaveBeenCalledWith('b1');
  await act(async () => undo(1)?.onPress?.());
  expect(undoCashOut).toHaveBeenCalledWith('p2');
  alert.mockRestore();
});

test('your own cash-out asks you to confirm, then opens your note and photos', async () => {
  (promptMoney as jest.Mock).mockResolvedValue(2500);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<PokerPanel {...view(false, 'p1')} />);
  await fireEvent.press(screen.getByRole('button', { name: 'Cash out' }));
  await waitFor(() => expect(alert).toHaveBeenCalled());
  expect((promptMoney as jest.Mock).mock.calls[0][1]).toBe('The cash-outs are already $30.00 more than the pot.');
  const [title, , buttons] = alert.mock.calls[0] as [string, string, { text: string; onPress?: () => Promise<void> }[]];
  expect(title).toBe('Cash out $25.00?');
  expect(setCashOut).not.toHaveBeenCalled();
  await buttons.find((b) => b.text === 'Cash out')?.onPress?.();
  expect(setCashOut).toHaveBeenCalledWith('p1', 2500, null);
  expect(mockPush).toHaveBeenCalledWith('/session/s1/wrap-up');
  alert.mockRestore();
});

describe('with chips', () => {
  const chips = [
    { color: 'white', valueCents: 25, standardCount: 8 },
    { color: 'red', valueCents: 100, standardCount: 4 },
  ];
  const chipView = (meId: string): SessionView => {
    const v = view(false, meId);
    return { ...v, session: { ...v.session, settings: { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20, chips } } };
  };

  test('buying in starts from the standard stack', async () => {
    const add = jest.requireMock('../poker_cash/api').addBuyIn as jest.Mock;
    add.mockResolvedValue({});
    (promptMoney as jest.Mock).mockClear();
    await render(<PokerPanel {...chipView('p1')} />);
    // Not awaited: the press waits for the chip sheet to close.
    void fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
    expect(await screen.findByText('Total $6.00')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'More red' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Buy in $7.00' }));
    await waitFor(() => expect(add).toHaveBeenCalledWith('p1', 700, { white: 8, red: 5 }));
    expect(promptMoney).not.toHaveBeenCalled();
  });

  test('cashing out is a count of each colour', async () => {
    (setCashOut as jest.Mock).mockClear();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<PokerPanel {...chipView('p1')} />);
    // Not awaited: the press waits for the chip sheet to close.
    void fireEvent.press(screen.getByRole('button', { name: 'Cash out' }));
    expect(await screen.findByText('Total $0.00')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('White chips'), '6');
    await fireEvent.changeText(screen.getByLabelText('Red chips'), '10');
    await fireEvent.press(screen.getByRole('button', { name: 'Cash out $11.50' }));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(alert.mock.calls[0][0]).toBe('Cash out $11.50?');
    alert.mockRestore();
  });

  test('Zero all clears the standard stack so a custom buy-in is counted from nothing', async () => {
    const add = jest.requireMock('../poker_cash/api').addBuyIn as jest.Mock;
    add.mockReset().mockResolvedValue({});
    await render(<PokerPanel {...chipView('p1')} />);
    // Not awaited: the press waits for the chip sheet to close.
    void fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
    expect(await screen.findByText('Total $6.00')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Zero all chips' }));
    expect(screen.getByText('Total $0.00')).toBeTruthy();
    expect(screen.getByLabelText('White chips').props.defaultValue).toBe('0');
    await fireEvent.press(screen.getByRole('button', { name: 'More red' }));
    await fireEvent.press(screen.getByRole('button', { name: 'More red' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Buy in $2.00' }));
    await waitFor(() => expect(add).toHaveBeenCalledWith('p1', 200, { white: 0, red: 2 }));
  });

  test('a player who busted cashes out with no chips, without typing an amount', async () => {
    (promptMoney as jest.Mock).mockClear();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<PokerPanel {...chipView('p1')} />);
    void fireEvent.press(screen.getByRole('button', { name: 'Cash out' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Cash out $0.00' }));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(alert.mock.calls[0][0]).toBe('Cash out $0.00?');
    expect(promptMoney).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  test('changing a cash-out starts from the chips saved with it', async () => {
    const v = chipView('p2');
    const players = v.players.map((p) => (p.id === 'p2' ? { ...p, cash_out_chips: { white: 0, red: 30 } } : p));
    await render(<PokerPanel {...v} players={players} />);
    void fireEvent.press(screen.getByRole('button', { name: 'Change cash-out' }));
    expect((await screen.findByLabelText('Red chips')).props.defaultValue).toBe('30');
    expect(screen.getByText('Total $30.00')).toBeTruthy();
  });

  test('a cash-out saves the chips by colour and shows how many of each are in the pot', async () => {
    (setCashOut as jest.Mock).mockClear();
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const v = chipView('p1');
    const buyIns = [
      { ...buyIn('b1', 'p1', 600, true), chip_counts: { white: 8, red: 4 } },
      { ...buyIn('b2', 'p2', 600, true), chip_counts: { white: 8, red: 4 } },
    ];
    // Carol cashed out typed before, so she's left out; set her as not cashed out.
    const players = v.players.map((p) => (p.id === 'p2' ? { ...p, cash_out_cents: null, is_live: true } : p));
    await render(<PokerPanel {...v} players={players} gameData={{ poker_cash: { buyIns } }} />);
    expect(screen.getAllByText('Chips in: 8 white, 4 red')).toHaveLength(2);
    // The chips by colour are on the Pot tab.
    await fireEvent.press(screen.getByRole('tab', { name: 'Pot' }));
    expect(screen.getByText('Chips in the pot')).toBeTruthy();
    void fireEvent.press(screen.getByRole('button', { name: 'Cash out' }));
    expect(await screen.findByText('16 in the pot')).toBeTruthy();
    expect(screen.getByText('8 in the pot')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Red chips'), '9');
    expect(screen.getByText('Only 8 in the pot')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Red chips'), '6');
    await fireEvent.changeText(screen.getByLabelText('White chips'), '4');
    await fireEvent.press(screen.getByRole('button', { name: 'Cash out $7.00' }));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    await buttons.find((b) => b.text === 'Cash out')?.onPress?.();
    expect(setCashOut).toHaveBeenCalledWith('p1', 700, { white: 4, red: 6 });
    alert.mockRestore();
  });

  test('once everyone has cashed out, a colour that does not match is called out', async () => {
    const v = chipView('p1');
    const buyIns = [
      { ...buyIn('b1', 'p1', 600, true), chip_counts: { white: 8, red: 4 } },
      { ...buyIn('b2', 'p2', 600, true), chip_counts: { white: 8, red: 4 } },
    ];
    // Same money, wrong colours: 4 white too few and 1 red too many.
    const players = [
      { ...v.players[0], cash_out_cents: 500, cash_out_chips: { white: 4, red: 4 }, is_live: false },
      { ...v.players[1], cash_out_cents: 700, cash_out_chips: { white: 8, red: 5 } },
    ];
    await render(<PokerPanel {...v} players={players} gameData={{ poker_cash: { buyIns } }} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Pot' }));
    expect(screen.getByText("Chips don't match by colour: 4 white not cashed out, 1 red too many cashed out. Recount those colours.")).toBeTruthy();
    expect(screen.getByLabelText('Red: 8 in, 9 out, -1 left')).toBeTruthy();
  });

  test('a typed amount is still possible', async () => {
    (promptMoney as jest.Mock).mockReset().mockResolvedValue(null);
    await render(<PokerPanel {...chipView('p1')} />);
    // Not awaited: the press waits for the chip sheet to close.
    void fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Type an amount instead' }));
    await waitFor(() => expect(promptMoney).toHaveBeenCalled());
  });
});

describe('the Pot and Activity tabs', () => {
  const buyIns = [buyIn('b1', 'p1', 2000, true), buyIn('b2', 'p2', 2000, true), buyIn('b3', 'p2', 1000, false)];

  test('without chips, the Pot tab shows the money in, back and still on the table', async () => {
    await render(<PokerPanel {...view(true, 'p1', true, buyIns)} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Pot' }));
    expect(screen.getByText('$50.00 · 3 buy-ins')).toBeTruthy();
    expect(screen.getByText('$30.00 · 1 cash-out')).toBeTruthy();
    expect(screen.getByText('Still on the table')).toBeTruthy();
    expect(screen.getAllByText('$20.00').length).toBeGreaterThan(0);
    expect(screen.getByText('Carol · $30.00')).toBeTruthy();
    expect(screen.getByText('Average buy-in')).toBeTruthy();
    expect(screen.getByText('$25.00')).toBeTruthy();
    expect(screen.getByText('Waiting to approve')).toBeTruthy();
    // No chip table and no explaining why.
    expect(screen.queryByText('Chips in the pot')).toBeNull();
    expect(screen.queryByText(/No chips/)).toBeNull();
  });

  test('the Activity tab lists every buy-in and cash-out', async () => {
    await render(<PokerPanel {...view(true, 'p1', true, buyIns)} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Activity' }));
    expect(screen.getAllByText(/bought in|rebought|cashed out/).length).toBeGreaterThanOrEqual(3);
    expect(screen.queryByText(/Show all/)).toBeNull();
  });

  test('the host adds a guest from the table', async () => {
    const onAddGuest = jest.fn();
    await render(<PokerPanel {...view(true, 'p1')} onAddGuest={onAddGuest} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Add a guest' }));
    expect(onAddGuest).toHaveBeenCalled();
  });
});

describe('buy-in limits and empty seats', () => {
  const limited = (isOwner: boolean, meId: string, buyIns: unknown[] = []): SessionView => {
    const v = view(isOwner, meId, false, buyIns);
    return {
      ...v,
      players: [seat('p1', 'Alice', null, false), seat('p2', 'Carol', null, false)],
      session: { ...v.session, owner_id: 'u-p1', settings: { minBuyInCents: 1000, maxBuyInCents: 4000 } } as SessionView['session'],
      onRemoveSeat: jest.fn(),
    };
  };
  let alert: jest.SpyInstance;
  beforeEach(() => {
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    (addBuyIn as jest.Mock).mockReset().mockResolvedValue({});
  });
  afterEach(() => alert.mockRestore());

  test('a player over the maximum is stopped', async () => {
    (promptMoney as jest.Mock).mockResolvedValue(5000);
    await render(<PokerPanel {...limited(false, 'p2')} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Over the maximum', expect.stringContaining('$40.00')));
    expect(addBuyIn).not.toHaveBeenCalled();
  });

  test('the host is warned and can add it anyway', async () => {
    (promptMoney as jest.Mock).mockResolvedValue(500);
    await render(<PokerPanel {...limited(true, 'p1')} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Under the minimum', expect.stringContaining('$10.00'), expect.anything()));
    expect(addBuyIn).not.toHaveBeenCalled();
    await act(async () => {
      (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((b) => b.text === 'Add anyway')?.onPress?.();
    });
    expect(addBuyIn).toHaveBeenCalledWith('p1', 500, null);
  });

  test('a small top-up after the first buy-in is fine', async () => {
    (promptMoney as jest.Mock).mockResolvedValue(500);
    await render(<PokerPanel {...limited(false, 'p2', [buyIn('b1', 'p2', 2000, true)])} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
    await waitFor(() => expect(addBuyIn).toHaveBeenCalledWith('p2', 500, null));
    expect(alert).not.toHaveBeenCalled();
  });

  test('a player with nothing in can leave; the host can take them off but not leave', async () => {
    const mine = limited(false, 'p2');
    await render(<PokerPanel {...mine} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Leave session' }));
    expect(mine.onRemoveSeat).toHaveBeenCalledWith(expect.objectContaining({ id: 'p2' }));
    const hosts = limited(true, 'p1');
    await render(<PokerPanel {...hosts} />);
    expect(screen.queryByRole('button', { name: 'Leave session' })).toBeNull();
    await pickFromMenu('Carol', 'Take off the table');
    expect(hosts.onRemoveSeat).toHaveBeenCalledWith(expect.objectContaining({ id: 'p2' }));
  });

  test('once there is a buy-in, the seat stays', async () => {
    await render(<PokerPanel {...limited(false, 'p2', [buyIn('b1', 'p2', 2000, false)])} />);
    expect(screen.queryByRole('button', { name: 'Leave session' })).toBeNull();
  });
});

describe('the Host tab', () => {
  const pending = [buyIn('b1', 'p1', 2000, true), buyIn('b2', 'p2', 4000, false)];

  test('only the host of a live session has it', async () => {
    const player = await render(<PokerPanel {...view(false, 'p2')} />);
    expect(screen.queryByRole('tab', { name: /Host/ })).toBeNull();
    await player.unmount();
    const ended = view(true, 'p1');
    ended.session = { ...ended.session, status: 'ended' } as SessionView['session'];
    await render(<PokerPanel {...ended} />);
    expect(screen.queryByRole('tab', { name: /Host/ })).toBeNull();
  });

  test('it approves and declines numbers, and holds the session controls', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const v = view(true, 'p1', false, pending);
    v.hostTools = hostTools();
    await render(<PokerPanel {...v} />);
    expect(screen.queryByRole('button', { name: 'End session' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: "Waiting on you: Carol's buy-in, Carol's cash-out" }));
    expect(screen.getByRole('tab', { name: 'Host (2)' }).props.accessibilityState.selected).toBe(true);
    expect(screen.getByRole('button', { name: 'End session' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: "Approve Carol's cash-out" }));
    await waitFor(() => expect(approveCashOut).toHaveBeenCalledWith('p2'));
    await fireEvent.press(screen.getByRole('button', { name: "Approve Carol's buy-in" }));
    await waitFor(() => expect(confirmBuyIns).toHaveBeenCalledWith(['b2'], true));
    await fireEvent.press(screen.getByRole('button', { name: "Decline Carol's buy-in" }));
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    await act(async () => buttons.find((b) => b.text === 'Decline')?.onPress?.());
    expect(removeBuyIn).toHaveBeenCalledWith('b2');
    alert.mockRestore();
  });

  test('a host with no seat starts on it', async () => {
    await render(<PokerPanel {...view(true, 'nobody')} />);
    expect(screen.getByRole('tab', { name: 'Host (1)' }).props.accessibilityState.selected).toBe(true);
  });
});

describe('with a bank', () => {
  const paid = (id: string, player: string, cents: number, how: string) => ({ ...buyIn(id, player, cents, true), payment: { paid_by: how } });
  const bankView = (isOwner: boolean, meId: string, buyIns: unknown[], payments = ['cash', 'app', 'owed'], tabs = {}): SessionView => ({
    ...view(isOwner, meId, true),
    session: { id: 's1', status: 'live', settings: { payments }, money_mode: 'bank', owner_id: 'u-p1' } as unknown as SessionView['session'],
    gameData: { poker_cash: { buyIns, tabs } },
  });

  test("a buy-in asks how it's paid, with the player's last choice first", async () => {
    (promptMoney as jest.Mock).mockReset().mockResolvedValue(2000);
    (addBuyIn as jest.Mock).mockReset().mockResolvedValue({});
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
    await render(<PokerPanel {...bankView(true, 'p1', [paid('b1', 'p1', 2000, 'owed')])} />);
    void fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
    await waitFor(() => expect(sheet).toHaveBeenCalled());
    const [opts, choose] = sheet.mock.calls[0];
    expect(opts.options).toEqual(['Credit (same as last time)', 'Cash', 'Payment app', 'Cancel']);
    expect(addBuyIn).not.toHaveBeenCalled();
    choose(1);
    await waitFor(() => expect(addBuyIn).toHaveBeenCalledWith('p1', 2000, null, 'cash'));
    sheet.mockRestore();
  });

  test('cancelling how it was paid cancels the buy-in', async () => {
    (promptMoney as jest.Mock).mockReset().mockResolvedValue(2000);
    (addBuyIn as jest.Mock).mockReset();
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, choose) => choose(3));
    await render(<PokerPanel {...bankView(true, 'p1', [])} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
    await waitFor(() => expect(sheet).toHaveBeenCalled());
    expect(addBuyIn).not.toHaveBeenCalled();
    sheet.mockRestore();
  });

  test('the bank shows what was bought in and paid out each way, and nothing about starting cash', async () => {
    // Alice paid $40 cash; Carol owed $20 and cashed out $30, so $10 was paid out.
    await render(<PokerPanel {...bankView(true, 'p1', [paid('b1', 'p1', 4000, 'cash'), paid('b2', 'p2', 2000, 'owed')])} />);
    expect(screen.getByText('Owed $20.00, so gets $10.00')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
    expect(screen.getByLabelText('Cash: $40.00 bought in, $10.00 paid out')).toBeTruthy();
    expect(screen.getByLabelText('Payment app: $0.00 bought in, $0.00 paid out')).toBeTruthy();
    expect(screen.getByLabelText('Credit: $20.00 bought in, $20.00 taken off cash-outs')).toBeTruthy();
    expect(screen.queryByText(/starting cash|in the box/i)).toBeNull();
  });

  test.each([
    [['app'], ['Venmo', 'Another payment app'], 'Venmo'],
    [['cash', 'owed'], ['Cash'], 'Cash'],
    [['cash', 'app'], ['Venmo', 'Cash', 'Another payment app', 'Some of each'], 'Cash'],
  ])('a payout only offers what %p takes, starting where the most money is', async (payments, options, first) => {
    await render(<PokerPanel {...bankView(true, 'p1', [paid('b1', 'p1', 4000, payments[0])], payments)} />);
    await pickFromMenu('Carol', 'Paid out by');
    expect(await screen.findByText('Pay Carol')).toBeTruthy();
    await screen.findByRole('radio', { name: options[0] });
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.props.accessibilityLabel)).toEqual(options);
    expect(screen.getByRole('radio', { name: first }).props.accessibilityState.checked).toBe(true);
  });

  test('a player never sees the bank', async () => {
    await render(<PokerPanel {...bankView(false, 'p2', [])} />);
    expect(screen.queryByRole('tab', { name: /^Host/ })).toBeNull();
    await fireEvent.press(screen.getByRole('tab', { name: 'Pot' }));
    expect(screen.queryByText('The bank')).toBeNull();
  });

  test('the host marks a debt as paid', async () => {
    const v = bankView(true, 'p1', [paid('b1', 'p2', 5000, 'owed'), paid('b2', 'p2', 1000, 'cash')]);
    await render(<PokerPanel {...v} />);
    expect(screen.getByText('Still owes $20.00')).toBeTruthy(); // owes 50, cashed out 30
    (setBuyInPaidBy as jest.Mock).mockClear();
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
    await fireEvent.press(screen.getByRole('button', { name: 'Options for Carol' }));
    const [menu, pick] = sheet.mock.calls[0];
    pick(menu.options.indexOf('Paid what they owe ($20.00)'));
    const [how, choose] = sheet.mock.calls[1];
    expect(how.options).toEqual(['Cash', 'Payment app', 'Cancel']);
    choose(1);
    await waitFor(() => expect(setBuyInPaidBy).toHaveBeenCalledWith('b1', 'app'));
    expect(setBuyInPaidBy).toHaveBeenCalledTimes(1);
    // Carol's $30 cash-out went towards the debt, so it's marked as going the same way.
    await waitFor(() => expect(setCashOutPaid).toHaveBeenCalledWith('p2', 3000));
    sheet.mockRestore();
  });

  test("a buy-in doesn't ask when there's only one way to pay", async () => {
    (promptMoney as jest.Mock).mockReset().mockResolvedValue(2000);
    (addBuyIn as jest.Mock).mockReset().mockResolvedValue({});
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
    await render(<PokerPanel {...bankView(true, 'p1', [], ['cash'])} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
    await waitFor(() => expect(addBuyIn).toHaveBeenCalledWith('p1', 2000, null, 'cash'));
    expect(sheet).not.toHaveBeenCalled();
    sheet.mockRestore();
  });

  test('a payout can be split between cash and the app', async () => {
    (promptMoney as jest.Mock).mockReset().mockResolvedValue(1000);
    (setCashOutPaid as jest.Mock).mockClear();
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
    await render(<PokerPanel {...bankView(true, 'p1', [paid('b1', 'p2', 500, 'owed')])} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Options for Carol' }));
    const [menu, pick] = sheet.mock.calls[0];
    pick(menu.options.indexOf('Paid out by: Not marked'));
    expect(await screen.findByText('Pay Carol')).toBeTruthy();
    await fireEvent.press(await screen.findByRole('radio', { name: 'Some of each' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enter the split' }));
    await waitFor(() => expect(setCashOutPaid).toHaveBeenCalledWith('p2', 1000));
    sheet.mockRestore();
  });

  test('past the credit limit the host is asked, and a player is told no', async () => {
    (promptMoney as jest.Mock).mockReset().mockResolvedValue(3000);
    (addBuyIn as jest.Mock).mockReset().mockResolvedValue({});
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const tabs = { p2: { limit: 5000, past: 4000, taken: 0 } };
    const v = bankView(false, 'p2', [], ['cash', 'owed'], tabs);
    v.players = v.players.map((p) => ({ ...p, cash_out_cents: null }));
    v.me = v.players.find((p) => p.id === 'p2') ?? null;
    const { unmount } = await render(<PokerPanel {...v} />);
    void fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
    await waitFor(() => expect(sheet).toHaveBeenCalled());
    expect(sheet.mock.calls[0][0].message).toBe('$10.00 credit left, with $40.00 unpaid from past games');
    sheet.mock.calls[0][1](1);
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Over the credit limit', expect.any(String), expect.any(Array)));
    expect(addBuyIn).not.toHaveBeenCalled();
    await unmount();

    sheet.mockClear();
    alert.mockClear();
    const host = bankView(true, 'p1', [], ['cash', 'owed'], tabs);
    host.players = v.players;
    await render(<PokerPanel {...host} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Options for Carol' }));
    sheet.mock.calls[0][1](sheet.mock.calls[0][0].options.indexOf('Add buy-in'));
    await waitFor(() => expect(sheet).toHaveBeenCalledTimes(2));
    sheet.mock.calls[1][1](1);
    await waitFor(() => expect(alert).toHaveBeenCalledWith('Go over the credit limit?', expect.any(String), expect.any(Array)));
    alert.mock.calls[0][2]?.[1].onPress?.();
    await waitFor(() => expect(addBuyIn).toHaveBeenCalledWith('p2', 3000, null, 'owed'));
    sheet.mockRestore();
    alert.mockRestore();
  });

  test('a payout can go toward past games first', async () => {
    (setCashOutPaid as jest.Mock).mockClear();
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation(() => undefined);
    await render(<PokerPanel {...bankView(true, 'p1', [], undefined, { p2: { limit: 0, past: 1000, taken: 0 } })} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Options for Carol' }));
    sheet.mock.calls[0][1](sheet.mock.calls[0][0].options.indexOf('Paid out by: Not marked'));
    await waitFor(() => expect(sheet).toHaveBeenCalledTimes(2));
    expect(sheet.mock.calls[1][0]).toMatchObject({ title: 'Carol owes $10.00 from past games', options: ['Take off $10.00', 'Another amount', 'Pay it all out'] });
    sheet.mock.calls[1][1](0);
    await waitFor(() => expect(takeFromPayout).toHaveBeenCalledWith('p2', 1000));
    await fireEvent.press(await screen.findByRole('radio', { name: 'Another payment app' }));
    await fireEvent.press(screen.getByRole('button', { name: 'I paid $20.00' }));
    await waitFor(() => expect(setCashOutPaid).toHaveBeenCalledWith('p2', 2000));
    sheet.mockRestore();
  });

  describe('paid through Venmo', () => {
    const sent = (id: string, player: string, cents: number, via: string | null = 'venmo') => ({ ...buyIn(id, player, cents, false), payment: { paid_by: 'app', via } });
    let alert: jest.SpyInstance;
    beforeEach(() => {
      (confirmBuyIns as jest.Mock).mockClear();
      (setCashOutPaid as jest.Mock).mockClear();
      alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    });
    afterEach(() => alert.mockRestore());
    /** Presses a button on the latest alert. */
    const choose = (text: string) =>
      act(async () => (alert.mock.calls[alert.mock.calls.length - 1][2] as { text: string; onPress?: () => void }[]).find((b) => b.text === text)?.onPress?.());

    test('a player pays the host, and nothing is added until they say it went through', async () => {
      (promptMoney as jest.Mock).mockReset().mockResolvedValue(5000);
      (addBuyIn as jest.Mock).mockReset().mockResolvedValue({});
      const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
      await render(<PokerPanel {...bankView(false, 'p2', [])} hostName="Alice" />);
      await fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
      expect(await screen.findByText('Goes to Alice, the bank tonight')).toBeTruthy();
      expect(getPaymentAccounts).toHaveBeenCalledWith('u-p1');
      await fireEvent.press(await screen.findByRole('button', { name: 'Pay $50.00 with Venmo' }));
      expect(open).toHaveBeenCalledWith(expect.stringMatching(/recipients=pat-example&amount=50\.00/));
      expect(addBuyIn).not.toHaveBeenCalled();
      await fireEvent.press(await screen.findByRole('button', { name: 'Yes, I paid' }));
      await waitFor(() => expect(addBuyIn).toHaveBeenCalledWith('p2', 5000, null, 'app', 'venmo'));
      open.mockRestore();
    });

    test('a player pays cash from the same sheet, for the host to approve', async () => {
      (promptMoney as jest.Mock).mockReset().mockResolvedValue(5000);
      (addBuyIn as jest.Mock).mockReset().mockResolvedValue({});
      await render(<PokerPanel {...bankView(false, 'p2', [])} hostName="Alice" />);
      await fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
      await fireEvent.press(await screen.findByRole('radio', { name: 'Cash' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Buy in $50.00 with cash' }));
      await waitFor(() => expect(addBuyIn).toHaveBeenCalledWith('p2', 5000, null, 'cash', undefined));
    });

    test('it shows as unconfirmed to the player, not as waiting for approval', async () => {
      await render(<PokerPanel {...bankView(false, 'p2', [sent('b2', 'p2', 5000)])} hostName="Alice" />);
      expect(screen.getByText('UNCONFIRMED $50.00')).toBeTruthy();
      expect(screen.getByText(/Alice confirms it once the money arrives/)).toBeTruthy();
      expect(screen.queryByText(/Waiting for the host to approve/)).toBeNull();
    });

    test('the host confirms each one, or says it never came, before ending', async () => {
      const v = { ...bankView(true, 'p1', [sent('b2', 'p2', 5000), sent('b3', 'p2', 2000, 'zelle')]), hostTools: hostTools() };
      await render(<PokerPanel {...v} />);
      await fireEvent.press(screen.getByRole('tab', { name: 'Host (2)' }));
      expect(screen.getByText(/^Zelle · /)).toBeTruthy();
      expect(screen.getByText('Confirm 2 payments to end the session.')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'End session' }).props.accessibilityState.disabled).toBe(true);
      await fireEvent.press(screen.getByRole('button', { name: "Carol's $50.00 arrived" }));
      await waitFor(() => expect(confirmBuyIns).toHaveBeenCalledWith(['b2'], true));
      await fireEvent.press(screen.getByRole('button', { name: "Carol's $20.00 didn’t arrive" }));
      expect(confirmBuyIns).toHaveBeenCalledTimes(1);
      await choose("Didn't arrive");
      expect(confirmBuyIns).toHaveBeenLastCalledWith(['b3'], false);
      await fireEvent.press(screen.getByRole('button', { name: 'All arrived' }));
      await choose('All arrived');
      expect(confirmBuyIns).toHaveBeenLastCalledWith(['b2', 'b3'], true);
    });

    test('a co-host sees the tag but leaves it to the host', async () => {
      const v = { ...bankView(false, 'p2', [sent('b1', 'p1', 5000)]), isCohost: true, myUserId: 'u-p2' };
      v.session = { ...v.session, owner_id: 'u-p9' } as SessionView['session'];
      await render(<PokerPanel {...v} />);
      expect(screen.getByText('UNCONFIRMED $50.00')).toBeTruthy();
      await fireEvent.press(screen.getByRole('tab', { name: 'Host' }));
      expect(screen.queryByRole('button', { name: /arrived/ })).toBeNull();
    });

    test('paying someone out asks about their buy-in first, and takes it off if it never came', async () => {
      await render(<PokerPanel {...bankView(true, 'p1', [sent('b2', 'p2', 1000)])} />);
      await pickFromMenu('Carol', 'Paid out by');
      await choose("Didn't arrive");
      expect(confirmBuyIns).toHaveBeenCalledWith(['b2'], false);
      const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
      // $30 cashed out, less the $10 that never came.
      await fireEvent.press(await screen.findByRole('button', { name: 'Pay $20.00 with Venmo' }));
      await fireEvent.press(await screen.findByRole('button', { name: 'Yes, I paid' }));
      await waitFor(() => expect(setCashOutPaid).toHaveBeenCalledWith('p2', 2000));
      open.mockRestore();
    });

    test('nothing is paid out while the host has not answered', async () => {
      await render(<PokerPanel {...bankView(true, 'p1', [sent('b2', 'p2', 1000)])} />);
      await pickFromMenu('Carol', 'Paid out by');
      await choose('Not now');
      expect(screen.queryByText('Pay Carol')).toBeNull();
      expect(confirmBuyIns).not.toHaveBeenCalled();
    });
  });

  test('the host turns credit on mid-game from the settings', async () => {
    await render(<PokerPanel {...bankView(true, 'p1', [paid('b1', 'p1', 4000, 'app')], ['cash', 'app'])} />);
    await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Payments you accept, Cash, App' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Credit' }));
    await waitFor(() => expect(setSessionPayments).toHaveBeenCalledWith('s1', ['cash', 'app', 'owed']));
  });
});

describe('who holds the bank', () => {
  const paid = (id: string, player: string, cents: number, how: string, approved = true) => ({ ...buyIn(id, player, cents, approved), payment: { paid_by: how } });
  /** Alice (p1) hosts, Carol (p2) cashed out $30, Dave (p3) is playing. */
  const v = (meId: string, bank: string | null, extra: Record<string, unknown> = {}, buyIns: unknown[] = [paid('b1', 'p1', 5000, 'cash'), paid('b2', 'p2', 4000, 'app')]): SessionView => {
    const base = view(meId === 'p1', meId, true);
    const players = [...base.players, seat('p3', 'Dave', null, false)];
    return {
      ...base,
      players,
      me: players.find((p) => p.id === meId) ?? null,
      session: { id: 's1', status: 'live', settings: {}, money_mode: 'bank', owner_id: 'u-p1', bank_id: bank } as unknown as SessionView['session'],
      gameData: { poker_cash: { buyIns, tabs: {}, appPayouts: { p2: 3000 }, ...extra } },
      hostName: 'Alice',
      bankName: bank === 'u-p3' ? 'Dave' : 'Alice',
      myUserId: `u-${meId}`,
      isCohost: bank === `u-${meId}` && meId !== 'p1',
      ...(meId === 'p1' ? { hostTools: hostTools() } : {}),
    };
  };
  const change = { id: 'ch1', fromUser: 'u-p1', fromName: 'Alice', toUser: 'u-p3', toName: 'Dave', cents: 6000, via: 'venmo', makeHost: false, status: 'sent' };

  test('the host sends the new bank what is still out, and stays the bank until they answer', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<PokerPanel {...v('p1', null)} />);
    await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Bank, You' }));
    // Carol has cashed out, so only Dave can take it. $90 came in and $30 went out.
    expect(screen.queryByRole('radio', { name: 'Carol' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Send Dave $60.00' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Pay $60.00 with Venmo' }));
    expect(changeBank).not.toHaveBeenCalled();
    await fireEvent.press(await screen.findByRole('button', { name: 'Yes, I paid' }));
    await waitFor(() => expect(changeBank).toHaveBeenCalledWith('s1', { to: 'u-p3', cents: 6000, via: 'venmo', makeHost: false }));
    expect(screen.queryByText('Change the bank')).toBeNull();
    open.mockRestore();
  });

  test('payments to the old bank are answered first', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<PokerPanel {...v('p1', null, {}, [paid('b3', 'p3', 5000, 'app', false)])} />);
    await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Bank, You' }));
    expect(alert).toHaveBeenCalledWith('Confirm 1 payment first', expect.any(String));
    expect(screen.queryByText('Change the bank')).toBeNull();
    alert.mockRestore();
  });

  test('the new bank says it arrived', async () => {
    await render(<PokerPanel {...v('p3', null, { bankChange: change })} />);
    expect(screen.getByText('Alice wants you to be the bank')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'It hasn’t arrived' }));
    await waitFor(() => expect(answerBankChange).toHaveBeenCalledWith('ch1', 'not_arrived'));
    await fireEvent.press(screen.getByRole('button', { name: 'Received, I’m the bank' }));
    await waitFor(() => expect(answerBankChange).toHaveBeenLastCalledWith('ch1', 'done'));
  });

  test('the old bank waits, hears what came in since, and can call it off', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await render(<PokerPanel {...v('p1', null, { bankChange: { ...change, cents: 4000 } })} />);
    expect(screen.getByText('Waiting for Dave')).toBeTruthy();
    expect(screen.getByText('$20.00 more has come in since. Send Dave that too.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
    expect(screen.getByRole('button', { name: 'End session' }).props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Call off the change' }));
    await act(async () => (alert.mock.calls[0][2] as { text: string; onPress?: () => void }[]).find((b) => b.text === 'Call it off')?.onPress?.());
    expect(cancelBankChange).toHaveBeenCalledWith('ch1');
    alert.mockRestore();
  });

  test('a player who is the bank confirms payments, and the host waits for them', async () => {
    const sent = [paid('b2', 'p2', 4000, 'app', false), paid('b1', 'p1', 5000, 'app', false)];
    const bank = await render(<PokerPanel {...v('p3', 'u-p3', {}, sent)} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Host (2)' }));
    // The host pays the bank like anyone else.
    expect(screen.getByRole('button', { name: "Alice's $50.00 arrived" })).toBeTruthy();
    await bank.unmount();
    await render(<PokerPanel {...v('p1', 'u-p3', {}, sent)} />);
    await fireEvent.press(screen.getByRole('tab', { name: 'Host' }));
    expect(screen.queryByRole('button', { name: /arrived/ })).toBeNull();
    expect(screen.getByText('Dave has to confirm 2 payments to end the session.')).toBeTruthy();
  });

  test('the host buys in by paying the bank', async () => {
    (promptMoney as jest.Mock).mockReset().mockResolvedValue(5000);
    await render(<PokerPanel {...v('p1', 'u-p3')} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Buy in' }));
    expect(await screen.findByText('Goes to Dave, the bank tonight')).toBeTruthy();
    expect(getPaymentAccounts).toHaveBeenLastCalledWith('u-p3');
  });

  test('a bank who cashes out is offered to hand it on', async () => {
    const mine = v('p1', null);
    mine.players = mine.players.map((p) => (p.id === 'p1' ? { ...p, cash_out_cents: 2000, cash_out_approved: true, is_live: false } : p));
    mine.me = mine.players[0];
    await render(<PokerPanel {...mine} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Change the bank' }));
    // Leaving, so the host goes too unless they say otherwise.
    expect(screen.getByRole('switch', { name: 'Make Dave the host too' }).props.value).toBe(true);
    expect(screen.getByRole('button', { name: 'Send Dave $40.00' })).toBeTruthy();
  });
});

describe('a co-host', () => {
  const cohostView = (buyIns: unknown[]) => ({
    ...view(false, 'p2', false, buyIns),
    session: { id: 's1', status: 'live', settings: {}, money_mode: 'settle', owner_id: 'u-p9' } as SessionView['session'],
    isCohost: true,
  });

  test("approves other players' numbers, but not their own", async () => {
    await render(<PokerPanel {...cohostView([buyIn('b1', 'p1', 2000, false), buyIn('b2', 'p2', 1000, false)])} />);
    // Carol (you) has a buy-in and a cash-out waiting for the host; only Alice's is yours.
    expect(screen.getByText('Waiting for the host to approve: $10.00 buy-in and cash-out')).toBeTruthy();
    await fireEvent.press(screen.getByRole('tab', { name: 'Host (1)' }));
    expect(screen.queryByRole('button', { name: "Approve Carol's buy-in" })).toBeNull();
    (confirmBuyIns as jest.Mock).mockClear();
    await fireEvent.press(screen.getByRole('button', { name: "Approve Alice's buy-in" }));
    await waitFor(() => expect(confirmBuyIns).toHaveBeenCalledWith(['b1'], true));
  });
});

describe('ending the night', () => {
  // Alice is in for $20 and still playing; Carol is in for $20 and cashed out $30.
  const both = [buyIn('b1', 'p1', 2000, true), buyIn('b2', 'p2', 2000, true)];
  const openHost = async (v: SessionView) => {
    await render(<PokerPanel {...v} />);
    await fireEvent.press(screen.getByRole('tab', { name: /^Host/ }));
  };
  /** The sheet has slid away, which is when iOS lets the next screen open. */
  const slidAway = () => act(async () => (modal.mock.contexts.slice(-1)[0] as { props: ModalProps }).props.onDismiss?.());
  let modal: jest.SpyInstance;
  afterEach(() => modal.mockRestore());
  beforeEach(() => {
    modal = jest.spyOn(Modal.prototype, 'render');
    (setCashOuts as jest.Mock).mockClear();
    (approveCashOut as jest.Mock).mockClear();
  });

  test('an approved cash-out is already counted, so only the missing player is entered', async () => {
    const tools = hostTools();
    await openHost({ ...view(true, 'p1', true, both), hostTools: tools });
    await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
    expect(screen.queryByLabelText("Carol's final chips")).toBeNull();
    expect(screen.getByText('$30.00')).toBeTruthy();
    expect(screen.getByText('$10.00 still to count · 1 player to go')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continue' }).props.accessibilityState.disabled).toBe(true);
    await fireEvent.changeText(screen.getByLabelText("Alice's final chips"), '5');
    expect(screen.getByText('$5.00 less than the buy-ins')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continue anyway' })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Alice's final chips"), '10');
    expect(screen.getByText('It adds up.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(setCashOuts).toHaveBeenCalledWith('s1', [{ playerId: 'p1', cents: 1000 }]));
    expect(approveCashOut).not.toHaveBeenCalled();
    expect(tools.onEnd).not.toHaveBeenCalled();
    await slidAway();
    expect(tools.onEnd).toHaveBeenCalledTimes(1);
  });

  test('a cash-out still waiting is filled in, and saving approves it', async () => {
    const tools = hostTools();
    await openHost({ ...view(true, 'p1', false, both), hostTools: tools });
    await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
    expect(screen.getByLabelText("Carol's final chips").props.value).toBe('30.00');
    await fireEvent.press(screen.getByRole('button', { name: 'Save and keep playing' }));
    await waitFor(() => expect(approveCashOut).toHaveBeenCalledWith('p2'));
    expect(setCashOuts).not.toHaveBeenCalled();
    expect(tools.onEnd).not.toHaveBeenCalled();
  });

  test('an approved cash-out can still be corrected', async () => {
    await openHost({ ...view(true, 'p1', true, both), hostTools: hostTools() });
    await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
    await fireEvent.press(screen.getByRole('button', { name: "Change Carol's final chips" }));
    await fireEvent.changeText(screen.getByLabelText("Carol's final chips"), '25');
    await fireEvent.press(screen.getByRole('button', { name: 'Save and keep playing' }));
    await waitFor(() => expect(setCashOuts).toHaveBeenCalledWith('s1', [{ playerId: 'p2', cents: 2500 }]));
  });

  test('a waiting buy-in is approved there before going on', async () => {
    (approveBuyIns as jest.Mock).mockClear();
    await openHost({ ...view(true, 'p1', true, [both[0], buyIn('b2', 'p2', 2000, false)]), hostTools: hostTools() });
    await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
    await fireEvent.changeText(screen.getByLabelText("Alice's final chips"), '10');
    expect(screen.getByRole('button', { name: 'Continue' }).props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getAllByRole('button', { name: "Approve Carol's buy-in" })[0]);
    await waitFor(() => expect(approveBuyIns).toHaveBeenCalledWith('p2'));
  });

  test('with everyone approved and adding up, it skips the count', async () => {
    const tools = hostTools();
    const v = view(true, 'p1', true, both);
    v.players[0] = seat('p1', 'Alice', 1000, true);
    await openHost({ ...v, hostTools: tools });
    await fireEvent.press(screen.getByRole('button', { name: 'End session' }));
    expect(tools.onEnd).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Final chips')).toBeNull();
  });

  test('a co-host counts the final chips but cannot end', async () => {
    await openHost({ ...view(false, 'nobody', true, both), isCohost: true });
    expect(screen.queryByRole('button', { name: 'End session' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Count final chips' }));
    expect(screen.queryByRole('button', { name: /^Continue/ })).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Alice's final chips"), '10');
    await fireEvent.press(screen.getByRole('button', { name: 'Save final chips' }));
    await waitFor(() => expect(setCashOuts).toHaveBeenCalledWith('s1', [{ playerId: 'p1', cents: 1000 }]));
  });
});

describe("a group that keeps the others' numbers private", () => {
  /** Your own seat is whole; the others come without their numbers. */
  const hidden = (status: 'live' | 'ended', extra: Partial<SessionView>): SessionView => {
    const out = status === 'ended';
    const players = [
      { ...seat('p1', 'Alice', null, false), is_live: !out },
      { ...seat('p2', 'Carol', null, false), is_live: false },
      { ...seat('p3', 'Dan', out ? 3500 : null, true), is_live: !out },
    ];
    return {
      ...view(false, 'p1', false, [buyIn('b1', 'p3', 5000, true)]),
      players,
      me: players[2],
      session: { id: 's1', status, settings: {}, money_mode: 'bank' } as SessionView['session'],
      ...extra,
    };
  };

  test('live, you see who is playing and your own numbers, and nothing adds up the table', async () => {
    await render(<PokerPanel {...hidden('live', { numbers: 'ranks' })} />);
    expect(screen.getByText('2 of 3')).toBeTruthy();
    expect(screen.queryByText('Pot')).toBeNull();
    expect(screen.queryByRole('tab')).toBeNull();
    expect(screen.getAllByText(/In for/)).toHaveLength(1);
    expect(screen.getByText('OUT')).toBeTruthy();
    expect(screen.getByText(/Places show once the game ends/)).toBeTruthy();
    // The prompt for your cash-out doesn't say what's left in a pot it can't know.
    (promptMoney as jest.Mock).mockResolvedValueOnce(null);
    await fireEvent.press(screen.getByRole('button', { name: 'Cash out' }));
    await waitFor(() => expect(promptMoney).toHaveBeenLastCalledWith('Cash out Dan', undefined, undefined));
  });

  test('ended, ranks show places in order with only your own amounts', async () => {
    await render(<PokerPanel {...hidden('ended', { numbers: 'ranks', places: { p1: 3, p2: 1, p3: 2 } })} />);
    expect(screen.getByText('2nd of 3')).toBeTruthy();
    expect(screen.getAllByText(/^(1st|3rd)$/).map((t) => t.props.children)).toEqual(['1st', '3rd']);
    expect(screen.getAllByText('-$15.00').length).toBeGreaterThan(0);
    expect(screen.queryByText(/buy-ins\./)).toBeNull();
  });

  test('ended, own numbers only: no places at all', async () => {
    await render(<PokerPanel {...hidden('ended', { numbers: 'own' })} />);
    expect(screen.queryByText(/1st|2nd|3rd/)).toBeNull();
    expect(screen.getByText('Carol')).toBeTruthy();
    expect(screen.getByText(/you only see your own/)).toBeTruthy();
  });
});
