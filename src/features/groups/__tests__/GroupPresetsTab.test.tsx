import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';

import { copyChipStack, deleteChipStack } from '../../../api/chipStacks';
import { copyPreset } from '../../../api/presets';
import type { Group } from '../../../api/types';
import { addedByLine, canAddGroupItems, canEditGroupItem, GroupPresetsTab } from '../GroupPresetsTab';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p) },
  useFocusEffect: () => undefined,
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/presets', () => ({
  listGroupPresets: () =>
    Promise.resolve([
      { id: 'gp1', name: 'Friday $20', game_kind: 'poker_cash', money_mode: 'bank', created_by: 'manav', addedByName: 'Manav', settings: { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 } },
    ]),
  listMyPresets: () =>
    Promise.resolve([
      { id: 'pr1', name: 'Deep stack', game_kind: 'poker_cash', money_mode: 'bank', settings: { variant: 'NLH', smallBlindCents: 25, bigBlindCents: 50 } },
      { id: 'pr2', name: 'friday $20', game_kind: 'poker_cash', money_mode: 'bank', settings: { variant: 'NLH', smallBlindCents: 10, bigBlindCents: 20 } },
    ]),
  copyPreset: jest.fn().mockResolvedValue({}),
  deletePreset: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../../api/chipStacks', () => ({
  listGroupChipStacks: () =>
    Promise.resolve([{ id: 'cs1', name: 'Home set', chips: [{ color: 'white', valueCents: 10, standardCount: 10 }], createdByName: null, addedBy: 'me', addedByName: 'Me' }]),
  listChipStacks: () => Promise.resolve([]),
  copyChipStack: jest.fn().mockResolvedValue(undefined),
  deleteChipStack: jest.fn().mockResolvedValue(undefined),
}));

const group = { id: 'g1', name: 'Friday Night Game', currency: 'USD', preset_editors: 'members' } as Group;
type Button = { text: string; onPress?: () => void };
const pressInAlert = (text: string) => {
  const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)[2] as Button[];
  buttons.find((b) => b.text === text)?.onPress?.();
};

beforeEach(() => {
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  mockPush.mockReset();
});

test('who can add and edit', () => {
  expect(canAddGroupItems({ preset_editors: 'members' }, 'member')).toBe(true);
  expect(canAddGroupItems({ preset_editors: 'admins' }, 'member')).toBe(false);
  expect(canAddGroupItems({ preset_editors: 'admins' }, 'admin')).toBe(true);
  expect(canAddGroupItems({ preset_editors: 'members' }, undefined)).toBe(false);
  expect(canEditGroupItem('me', 'me', 'member')).toBe(true);
  expect(canEditGroupItem('ann', 'me', 'member')).toBe(false);
  expect(canEditGroupItem('ann', 'me', 'owner')).toBe(true);
  expect(addedByLine('me', 'Me', 'me')).toBe('Added by you');
  expect(addedByLine('ann', 'Ann', 'me')).toBe('Added by Ann');
  expect(addedByLine(null, null, 'me')).toBeNull();
});

test("shows the group's presets and chip stacks, with who added each", async () => {
  await render(<GroupPresetsTab group={group} myId="me" role="member" />);
  expect(await screen.findByText('Friday $20')).toBeTruthy();
  expect(screen.getByText('Added by Manav')).toBeTruthy();
  expect(screen.getByText('Home set')).toBeTruthy();
  expect(screen.getByText('Added by you')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Add a preset for the group' })).toBeTruthy();
});

test('with owner and admins only, members get no + buttons', async () => {
  await render(<GroupPresetsTab group={{ ...group, preset_editors: 'admins' }} myId="me" role="member" />);
  await screen.findByText('Friday $20');
  expect(screen.queryByRole('button', { name: 'Add a preset for the group' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Add a chip stack for the group' })).toBeNull();
});

test("••• on someone else's preset only offers saving a copy", async () => {
  await render(<GroupPresetsTab group={group} myId="me" role="member" />);
  await fireEvent.press(await screen.findByRole('button', { name: 'More for Friday $20' }));
  const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)[2] as Button[];
  expect(buttons.map((b) => b.text)).toEqual(['Save a copy to my presets', 'Cancel']);
  pressInAlert('Save a copy to my presets');
  await waitFor(() => expect(copyPreset).toHaveBeenCalledWith('gp1'));
});

test('••• on your own stack can edit or remove it', async () => {
  await render(<GroupPresetsTab group={group} myId="me" role="member" />);
  await fireEvent.press(await screen.findByRole('button', { name: 'More for Home set' }));
  pressInAlert('Edit');
  expect(mockPush).toHaveBeenCalledWith('/group/g1/stack?stack=cs1');
  await fireEvent.press(screen.getByRole('button', { name: 'More for Home set' }));
  pressInAlert('Remove from group');
  await waitFor(() => expect(deleteChipStack).toHaveBeenCalledWith('cs1'));
  expect(copyChipStack).not.toHaveBeenCalled();
});

test('the + sheet copies one of yours in, or makes a new one', async () => {
  await render(<GroupPresetsTab group={group} myId="me" role="member" />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Add a preset for the group' }));
  // One with the same name as a group preset is already there.
  expect(await screen.findByText('In group')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Add Deep stack to the group' }));
  await waitFor(() => expect(copyPreset).toHaveBeenCalledWith('pr1', 'g1'));
  await fireEvent.press(screen.getByRole('button', { name: 'Make a new preset' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/preset');
});
