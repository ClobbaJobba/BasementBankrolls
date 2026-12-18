import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { saveChipStack } from '../../../api/chipStacks';
import { startSession } from '../../../api/sessions';
import { NewSessionScreen, startErrorText } from '../NewSessionScreen';
import { ActionSheetIOS } from 'react-native';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ router: { replace: (p: string) => mockReplace(p) }, useLocalSearchParams: () => ({ id: 'g1' }) }));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/groups', () => ({ getGroup: () => Promise.resolve({ id: 'g1', currency: 'USD' }) }));
jest.mock('../../../api/chipStacks', () => ({
  saveChipStack: jest.fn().mockResolvedValue({ id: 'cs9' }),
  listChipStacks: () =>
    Promise.resolve([
      { id: 'cs1', name: '$20 buy-in', chips: [{ color: 'white', valueCents: 10, standardCount: 10 }, { color: 'green', valueCents: 500, standardCount: 1 }] },
    ]),
}));
jest.mock('../../../api/presets', () => ({
  listMyPresets: () =>
    Promise.resolve([
      { id: 'pr1', name: 'Friday 1/2', game_kind: 'poker_cash', money_mode: 'bank', settings: { variant: 'NLH', smallBlindCents: 100, bigBlindCents: 200 } },
      { id: 'pr2', name: 'No bank 1/2', game_kind: 'poker_cash', money_mode: 'settle', settings: { variant: 'NLH', smallBlindCents: 100, bigBlindCents: 200 } },
    ]),
}));
jest.mock('../../../api/sessions', () => ({ startSession: jest.fn() }));

const start = startSession as jest.Mock;

beforeEach(() => {
  start.mockReset().mockResolvedValue({ id: 's9' });
  mockReplace.mockReset();
});

test('starting poker with no preset is the default', async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: undefined, moneyMode: 'bank' }));
  expect(mockReplace).toHaveBeenCalledWith('/session/s9');
});

test('you can pick a preset', async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'Friday 1/2' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: 'pr1', moneyMode: 'bank' }));
});

test('you can choose settle up after instead of a bank', async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'Settle up after' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Start session' }));
  await waitFor(() => expect(start).toHaveBeenCalledWith('g1', { gameKind: 'poker_cash', presetId: undefined, moneyMode: 'settle' }));
});

test("picking a preset takes its money choice, which can still be changed", async () => {
  await render(<NewSessionScreen />);
  await fireEvent.press(await screen.findByRole('radio', { name: 'No bank 1/2' }));
  expect(screen.getByRole('radio', { name: 'Settle up after' }).props.accessibilityState.selected).toBe(true);
  await fireEvent.press(screen.getByRole('radio', { name: 'Bank' }));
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
