import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { PresetsScreen, presetRows } from '../PresetsScreen';
import { addSharedPreset, createPreset, dismissPresetShare, listMyPresets, listPresetShares } from '../../../api/presets';

// The header's gold + renders in place, so tests can press it.
jest.mock('expo-router', () => ({
  Stack: {
    Screen: ({ options }: { options?: { headerLeft?: () => React.ReactNode; headerRight?: () => React.ReactNode } }) => (
      <>
        {options?.headerLeft?.()}
        {options?.headerRight?.()}
      </>
    ),
  },
  useFocusEffect: jest.fn(),
}));
jest.mock('../../../api/groups', () => ({ listMyGroups: jest.fn().mockResolvedValue([{ id: 'g1', currency: 'USD' }]) }));
jest.mock('../../../api/chipStacks', () => ({ listChipStacks: jest.fn().mockResolvedValue([]) }));
jest.mock('../../../api/people', () => ({ listFriends: jest.fn().mockResolvedValue([]) }));
jest.mock('../../../api/presets', () => ({
  ...jest.requireActual('../../../api/presets'),
  listMyPresets: jest.fn(),
  listPresetShares: jest.fn().mockResolvedValue([]),
  addSharedPreset: jest.fn(),
  dismissPresetShare: jest.fn(),
  sharePreset: jest.fn(),
  createPreset: jest.fn(),
  updatePreset: jest.fn(),
  deletePreset: jest.fn(),
}));

const list = listMyPresets as jest.Mock;
const create = createPreset as jest.Mock;

beforeEach(() => {
  list.mockReset();
  create.mockReset();
});

test('lists saved presets with their stakes', async () => {
  list.mockResolvedValue([{ id: 'p1', name: 'Friday', settings: { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 } }]);
  await render(<PresetsScreen />);
  expect(await screen.findByText('Friday')).toBeTruthy();
  expect(screen.getByText('$0.10/$0.20')).toBeTruthy();
  expect(screen.getByText('Bank')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Share Friday' })).toBeTruthy();
});

test('with no presets, the empty card offers to add one', async () => {
  list.mockResolvedValue([]);
  await render(<PresetsScreen />);
  expect(await screen.findByText('No presets yet')).toBeTruthy();
  // One in the header, one on the empty card; the card's is the last.
  const buttons = screen.getAllByRole('button', { name: 'Add a preset' });
  expect(buttons).toHaveLength(2);
  await fireEvent.press(buttons[1]);
  expect(screen.getByLabelText('Name')).toBeTruthy();
});

test('presetRows lays out the stakes, buy-in, limits and money', () => {
  expect(
    presetRows(
      {
        name: 'Deep',
        money_mode: 'settle',
        settings: { variant: 'PLO', smallBlindCents: 25, bigBlindCents: 50, defaultBuyInCents: 4000, minBuyInCents: 2000 },
      } as never,
      'USD',
    ),
  ).toEqual([
    { label: 'Game', value: 'PLO' },
    { label: 'Blinds', value: '$0.25/$0.50' },
    { label: 'Usual buy-in', value: '$40.00', tone: 'gold' },
    { label: 'Buy-in limits', value: 'From $20.00' },
    { label: 'Money', value: 'Settle up after' },
  ]);
});

test('adds a preset in cents', async () => {
  list.mockResolvedValue([]);
  create.mockResolvedValue({ id: 'p2' });
  await render(<PresetsScreen />);
  await fireEvent.press((await screen.findAllByRole('button', { name: 'Add a preset' }))[0]);
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Dime game');
  await fireEvent.changeText(screen.getByLabelText('Small blind'), '0.10');
  await fireEvent.changeText(screen.getByLabelText('Big blind'), '0.05');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('The big blind must be at least the small blind.')).toBeTruthy();
  expect(create).not.toHaveBeenCalled();

  await fireEvent.changeText(screen.getByLabelText('Big blind'), '0.20');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith('Dime game', { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 }, undefined, 'bank'),
  );
});

test('a preset can remember settle up after', async () => {
  list.mockResolvedValue([]);
  create.mockResolvedValue({ id: 'p3' });
  await render(<PresetsScreen />);
  await fireEvent.press((await screen.findAllByRole('button', { name: 'Add a preset' }))[0]);
  await fireEvent.changeText(screen.getByLabelText('Name'), 'No bank');
  await fireEvent.changeText(screen.getByLabelText('Small blind'), '0.10');
  await fireEvent.changeText(screen.getByLabelText('Big blind'), '0.20');
  await fireEvent.press(screen.getByRole('tab', { name: 'Settle up after' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith('No bank', { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 }, undefined, 'settle'),
  );
});

test('presets are stakes only: no chip editor, and saving an old preset drops its chips', async () => {
  const update = jest.requireMock('../../../api/presets').updatePreset as jest.Mock;
  update.mockReset().mockResolvedValue(undefined);
  list.mockResolvedValue([
    {
      id: 'p9',
      name: 'Old',
      money_mode: 'bank',
      createdByName: null,
      settings: { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20, defaultBuyInCents: 600, chips: [{ color: 'white', valueCents: 25, standardCount: 24 }] },
    },
  ]);
  await render(<PresetsScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Edit Old' }));
  expect(screen.queryByRole('button', { name: 'Add a chip colour' })).toBeNull();
  expect(screen.getByText('Preview')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() =>
    expect(update).toHaveBeenCalledWith('p9', 'Old', { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20, defaultBuyInCents: 600 }, 'bank'),
  );
});

test('the preview card follows what you type', async () => {
  list.mockResolvedValue([]);
  await render(<PresetsScreen />);
  await fireEvent.press((await screen.findAllByRole('button', { name: 'Add a preset' }))[0]);
  expect(screen.getByText('New preset')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Name'), 'Dime game');
  await fireEvent.changeText(screen.getByLabelText('Small blind'), '0.10');
  await fireEvent.changeText(screen.getByLabelText('Big blind'), '0.20');
  expect(screen.getByText('Dime game')).toBeTruthy();
  expect(screen.getByText('$0.10/$0.20')).toBeTruthy();
});

test('a preset added from a friend shows who created it', async () => {
  list.mockResolvedValue([
    { id: 'p5', name: 'Bob game', money_mode: 'bank', settings: { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 }, createdByName: 'Bob' },
    { id: 'p6', name: 'Mine', money_mode: 'bank', settings: {}, createdByName: null },
  ]);
  await render(<PresetsScreen />);
  expect(await screen.findByText('Bob game')).toBeTruthy();
  expect(screen.getAllByText('Created by Bob')).toHaveLength(1);
});

test('presets friends share wait at the top to be added', async () => {
  list.mockResolvedValue([]);
  (listPresetShares as jest.Mock).mockResolvedValueOnce([
    { id: 'sh1', fromName: 'Bob', createdByName: 'Alice', preset: { id: 'p7', name: 'Deep stack', money_mode: 'bank', settings: {} } },
  ]);
  await render(<PresetsScreen />);
  expect(await screen.findByText('Deep stack')).toBeTruthy();
  expect(screen.getByText('Shared with you · 1')).toBeTruthy();
  expect(screen.getByText('From Bob · created by Alice')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Add Deep stack' }));
  await waitFor(() => expect(addSharedPreset).toHaveBeenCalledWith('sh1'));
});

test('a shared preset can be dismissed with ✕', async () => {
  list.mockResolvedValue([]);
  (listPresetShares as jest.Mock).mockResolvedValueOnce([
    { id: 'sh2', fromName: 'Bob', createdByName: 'Bob', preset: { id: 'p8', name: 'Bob stack', money_mode: 'bank', settings: {} } },
  ]);
  await render(<PresetsScreen />);
  expect(await screen.findByText('From Bob')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Dismiss Bob stack' }));
  await waitFor(() => expect(dismissPresetShare).toHaveBeenCalledWith('sh2'));
});
