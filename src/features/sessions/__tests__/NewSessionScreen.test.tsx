import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { saveChipStack } from '../../../api/chipStacks';
import { startSession } from '../../../api/sessions';
import { planParam } from '../../nights/plan';
import { NewSessionScreen, startErrorText } from '../NewSessionScreen';
import { ActionSheetIOS } from 'react-native';

const mockReplace = jest.fn();
const mockDismissTo = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { dismissTo: (p: string) => mockDismissTo(p), replace: (p: string) => mockReplace(p), push: (p: string) => mockPush(p) },
  useLocalSearchParams: () => ({ id: 'g1', plan: mockPlan }),
  useFocusEffect: () => undefined,
  Stack: { Screen: () => null },
}));
let mockPlan: string | undefined;
const mockSchedule = jest.fn((_group: string, _night: unknown) => Promise.resolve('n9'));
const mockUpdate = jest.fn((_id: string, _night: unknown) => Promise.resolve());
jest.mock('../../../api/nights', () => ({
  scheduleGame: (group: string, night: unknown) => mockSchedule(group, night),
  updateGameNight: (id: string, night: unknown) => mockUpdate(id, night),
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
let mockEditors = 'members';
jest.mock('../../../api/groups', () => ({
  getGroup: () => Promise.resolve({ id: 'g1', currency: 'USD', preset_editors: mockEditors }),
  listGroupMembers: () => Promise.resolve([{ userId: 'me', role: 'member', displayName: 'Lucas' }, { userId: 'u2', role: 'member', displayName: 'Maya' }]),
}));
// The group's lists (shown first) hold the same presets and stacks as yours unless
// mockGroupEmpty; mockNothingSaved empties both.
let mockNothingSaved = false;
let mockGroupEmpty = false;
const mockStacks = () => [
  { id: 'cs1', name: '$20 buy-in', chips: [{ color: 'white', valueCents: 10, standardCount: 10 }, { color: 'green', valueCents: 500, standardCount: 1 }] },
];
const mockPresets = () => [
  { id: 'pr1', name: 'Friday 1/2', game_kind: 'poker_cash', money_mode: 'bank', settings: { variant: 'NLH', smallBlindCents: 100, bigBlindCents: 200 } },
  { id: 'pr2', name: 'No bank 1/2', game_kind: 'poker_cash', money_mode: 'settle', settings: { variant: 'NLH', smallBlindCents: 100, bigBlindCents: 200 } },
];
jest.mock('../../../api/chipStacks', () => ({
  saveChipStack: jest.fn().mockResolvedValue({ id: 'cs9' }),
  listChipStacks: () => Promise.resolve(mockNothingSaved ? [] : mockStacks()),
  listGroupChipStacks: () => Promise.resolve(mockNothingSaved || mockGroupEmpty ? [] : mockStacks()),
}));
jest.mock('../../../api/presets', () => ({
  listMyPresets: () => Promise.resolve(mockNothingSaved ? [] : mockPresets()),
  listGroupPresets: () =>
    Promise.resolve(
      mockNothingSaved ? [] : mockGroupEmpty ? [] : [{ id: 'gp1', name: 'Group $20', game_kind: 'poker_cash', money_mode: 'bank', settings: { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 } }, ...mockPresets()],
    ),
}));
jest.mock('../../../api/sessions', () => ({ startSession: jest.fn(), getLastSetup: () => Promise.resolve(mockLast) }));
let mockLast: unknown = null;

const start = startSession as jest.Mock;

beforeEach(() => {
  mockPlan = undefined;
  mockLast = null;
  mockNothingSaved = false;
  mockGroupEmpty = false;
  mockEditors = 'members';
  mockPush.mockReset();
  start.mockReset().mockResolvedValue({ id: 's9' });
  mockReplace.mockReset();
});

test('starting poker with no preset is the default', async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: undefined, moneyMode: 'bank' }));
  expect(mockReplace).toHaveBeenCalledWith('/session/s9');
});

test('you can host without playing', async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Just hosting' }));
  expect(screen.getByText("No preset · you'll host, not playing")).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: undefined, moneyMode: 'bank', playing: false }));
});

test('you can pick a preset', async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'Friday 1/2' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: 'pr1', moneyMode: 'bank' }));
});

test('you can choose settle up after instead of a bank', async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('tab', { name: 'Settle up' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: undefined, moneyMode: 'settle' }));
});

test("picking a preset takes its money choice, which can still be changed", async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'No bank 1/2' }));
  expect(screen.getByRole('tab', { name: 'Settle up' }).props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByRole('tab', { name: 'Bank' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: 'pr2', moneyMode: 'bank' }));
});

test('flips are logged from the group page, not started as a live session', async () => {
  await render(<NewSessionScreen />);
  await screen.findByRole('button', { name: 'Start session' });
  expect(screen.queryByRole('radio', { name: 'Flips' })).toBeNull();
});

test('explains being stuck in another session', () => {
  expect(startErrorText('already_in_live_session')).toMatch(/Cash out/);
});

test('a saved chip stack can be picked, with or without a preset', async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: '$20 buy-in' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  const chips = [{ color: 'white', valueCents: 10, standardCount: 10 }, { color: 'green', valueCents: 500, standardCount: 1 }];
  await waitFor(() =>
    expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: undefined, moneyMode: 'bank', settings: { chips } }),
  );

  start.mockClear();
  await fireEvent.press(screen.getByRole('radio', { name: 'Friday 1/2' }));
  await fireEvent.press(screen.getByRole('radio', { name: '$20 buy-in' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() =>
    expect(start).toHaveBeenCalledWith('g1', {
      gameKind: 'poker_cash',
      presetId: 'pr1',
      moneyMode: 'bank',
      settings: { variant: 'NLH', smallBlindCents: 100, bigBlindCents: 200, chips, defaultBuyInCents: 600 },
    }),
  );
});

test('a custom chip stack can be built, and saved if named', async () => {
  await render(<NewSessionScreen />);
  expect(await screen.findByRole('radio', { name: "Don't track chips" })).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Build a custom stack' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  expect(await screen.findByText('Add at least one chip colour.')).toBeTruthy();
  expect(start).not.toHaveBeenCalled();
  chooseFromSheet('White');
  await fireEvent.press(screen.getByRole('button', { name: 'Add a chip colour' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  expect(await screen.findByText('Give this chip a value above zero.')).toBeTruthy();

  await fireEvent.changeText(screen.getByLabelText('White value'), '0.25');
  await fireEvent.changeText(screen.getByLabelText('In standard stack'), '40');
  await fireEvent.changeText(screen.getByLabelText('Save as (optional)'), 'Quarters');
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  const chips = [{ color: 'white', valueCents: 25, standardCount: 40 }];
  await waitFor(() =>
    expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: undefined, moneyMode: 'bank', settings: { chips } }),
  );
  expect(saveChipStack).toHaveBeenCalledWith(null, 'Quarters', chips);
});

/** Answers the next action sheet by choosing the option with this label. */
function chooseFromSheet(label: string) {
  jest
    .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
    .mockImplementationOnce((o, cb) => cb((o.options as string[]).indexOf(label)));
}

test('the card at the top fills in with the preset and chips you pick', async () => {
  await render(<NewSessionScreen />);
  expect(await screen.findByText("No preset · you'll host")).toBeTruthy();
  expect(screen.getByText('Not tracked')).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Friday 1/2' }));
  await fireEvent.press(screen.getByRole('radio', { name: '$20 buy-in' }));
  expect(screen.getByText("Poker · group preset · you'll host")).toBeTruthy();
  expect(screen.getByText('$1.00 / $2.00')).toBeTruthy();
  expect(screen.getByText('$20 buy-in · 2 colours')).toBeTruthy();
  // The stack's standard pile ($1.00 of white and a $5.00 green) is the usual buy-in.
  expect(screen.getByText('$6.00')).toBeTruthy();
});

test('with nothing saved yet, you can go and make a preset or a chip stack', async () => {
  mockNothingSaved = true;
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'Presets from: Mine' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Chip stacks from: Mine' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'Make a preset' }));
  expect(mockPush).toHaveBeenCalledWith('/presets');
  await fireEvent.press(screen.getByRole('button', { name: 'Save a chip stack' }));
  expect(mockPush).toHaveBeenCalledWith('/chip-tool');
  expect(screen.queryByText(/typed in as amounts|pays the bank/)).toBeNull();
});

test("the lists open on the group's presets, and Mine switches to yours", async () => {
  await render(<NewSessionScreen />);
  expect(await screen.findByRole('radio', { name: 'Group $20' })).toBeTruthy();
  await fireEvent.press(screen.getByRole('radio', { name: 'Presets from: Mine' }));
  expect(screen.queryByRole('radio', { name: 'Group $20' })).toBeNull();
  await fireEvent.press(screen.getByRole('radio', { name: 'Friday 1/2' }));
  expect(screen.getByText("Poker · your preset · you'll host")).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: 'pr1', moneyMode: 'bank' }));
});

test("a group preset starts the session from the group's list", async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'Group $20' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: 'gp1', moneyMode: 'bank' }));
});

test('a group with no presets says so, with a button to add one if you may', async () => {
  mockGroupEmpty = true;
  await render(<NewSessionScreen />);
  expect(await screen.findByText('This group has no presets yet.')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Add one for the group' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/preset');
  await fireEvent.press(screen.getByRole('button', { name: 'Add a chip stack for the group' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/stack');
});

test('when only owners and admins add presets, members see no add buttons', async () => {
  mockGroupEmpty = true;
  mockEditors = 'admins';
  await render(<NewSessionScreen />);
  expect(await screen.findByText('This group has no presets yet.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Add one for the group' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Add a chip stack for the group' })).toBeNull();
});

test("starts from what the group accepted last time, with credit off until the host turns it on", async () => {
  mockLast = { gameKind: 'poker_cash', settings: { payments: ['cash', 'owed'] }, moneyMode: 'bank' };
  await render(<NewSessionScreen />);
  const box = (name: string) => screen.getByRole('checkbox', { name }).props.accessibilityState.checked;
  await screen.findByRole('checkbox', { name: 'Cash' });
  expect([box('Cash'), box('Payment app'), box('Credit')]).toEqual([true, false, false]);
  await fireEvent.press(screen.getByRole('checkbox', { name: 'Credit' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalled());
  expect(start.mock.calls[0][1].settings).toEqual({ payments: ['cash', 'owed'] });
});

describe('with a plan', () => {
  const plan = { startsAt: new Date(2100, 0, 1, 20), place: 'My place', address: '', seats: 6, note: '' };

  test('the same page schedules the game', async () => {
    mockPlan = decodeURIComponent(planParam(plan));
    await render(<NewSessionScreen />);
    expect(await screen.findByText(/8:00 PM · My place/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: /Group \$20/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Schedule game' }));
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/night/n9'));
    expect(start).not.toHaveBeenCalled();
    expect(mockSchedule).toHaveBeenCalledWith('g1', expect.objectContaining({ seats: 6, place: 'My place', gameKind: 'poker_cash', presetId: 'gp1', moneyMode: 'bank' }));
  });

  test('changing a night saves it, without asking if you play', async () => {
    mockPlan = decodeURIComponent(planParam(plan, 'n1'));
    await render(<NewSessionScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/night/n1'));
    expect(screen.queryByText('Are you playing?')).toBeNull();
    expect(mockUpdate).toHaveBeenCalledWith('n1', expect.objectContaining({ seats: 6, presetId: null }));
  });
});

test("the bank is you unless you pick someone else in the group", async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Someone else' }));
  await fireEvent.press(screen.getByRole('radio', { name: 'Maya' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', expect.objectContaining({ bankUserId: 'u2' })));
  // Settling up after has no bank.
  await fireEvent.press(screen.getByRole('tab', { name: 'Settle up' }));
  expect(screen.queryByRole('radio', { name: 'Maya' })).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledTimes(2));
  expect(start.mock.calls[1][1]).not.toHaveProperty('bankUserId');
});
