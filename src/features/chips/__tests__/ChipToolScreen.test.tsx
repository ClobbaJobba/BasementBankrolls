import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { addSharedChipStack, dismissChipStackShare, listChipStacks, listChipStackShares, saveChipStack } from '../../../api/chipStacks';
import { ChipToolScreen, formatAmount, stackBadge } from '../ChipToolScreen';
import { ActionSheetIOS } from 'react-native';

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
}));
jest.mock('../../../api/people', () => ({ listFriends: jest.fn().mockResolvedValue([]) }));
jest.mock('../../../api/chipStacks', () => ({
  listChipStacks: jest.fn(),
  listChipStackShares: jest.fn(),
  addSharedChipStack: jest.fn(),
  dismissChipStackShare: jest.fn(),
  shareChipStack: jest.fn(),
  saveChipStack: jest.fn(),
  deleteChipStack: jest.fn(),
}));

const STARTER = [
  { color: 'white', valueCents: 10, standardCount: 10 },
  { color: 'black', valueCents: 20, standardCount: 10 },
  { color: 'red', valueCents: 50, standardCount: 8 },
  { color: 'blue', valueCents: 100, standardCount: 8 },
  { color: 'green', valueCents: 500, standardCount: 1 },
];

beforeEach(() => {
  (listChipStacks as jest.Mock).mockReset().mockResolvedValue([{ id: 'cs1', name: '$20 buy-in', chips: STARTER, createdByName: null }]);
  (listChipStackShares as jest.Mock).mockReset().mockResolvedValue([]);
  (saveChipStack as jest.Mock).mockReset().mockResolvedValue({ id: 'cs2' });
});

test('the starter stack adds up to $20', () => {
  expect(stackBadge(STARTER)).toBe('Standard 20.00');
});

test('saved stacks are listed, and a new one can be saved', async () => {
  await render(<ChipToolScreen />);
  expect(await screen.findByText('$20 buy-in')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Save a new stack' }));
  await fireEvent.changeText(screen.getByLabelText('Stack name'), 'Big game');
  expect(screen.queryByLabelText('White value')).toBeNull();
  chooseFromSheet('White');
  await fireEvent.press(screen.getByRole('button', { name: 'Add a chip colour' }));
  await fireEvent.changeText(screen.getByLabelText('White value'), '1');
  await fireEvent.changeText(screen.getByLabelText('In standard stack'), '20');
  expect(screen.getAllByText('Standard 20.00').length).toBeGreaterThan(0);
  expect(screen.getByText('Standard stack')).toBeTruthy();
  expect(screen.getByText('Big game')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(saveChipStack).toHaveBeenCalledWith(null, 'Big game', [{ color: 'white', valueCents: 100, standardCount: 20 }]));
});

test('amounts show without a currency, and there is no stack counter', async () => {
  expect(formatAmount(125050)).toBe('1,250.50');
  await render(<ChipToolScreen />);
  expect(await screen.findByText('$20 buy-in')).toBeTruthy();
  expect(screen.queryByText('Count a stack')).toBeNull();
});

test('stacks friends share wait at the top, showing who created them', async () => {
  (listChipStackShares as jest.Mock).mockResolvedValue([
    { id: 'sh1', fromName: 'Bob', stack: { id: 'cs7', name: 'Deep stack', chips: STARTER, createdByName: 'Alice' } },
  ]);
  await render(<ChipToolScreen />);
  expect(await screen.findByText('Deep stack')).toBeTruthy();
  expect(screen.getByText('Shared with you · 1')).toBeTruthy();
  expect(screen.getByText('From Bob · created by Alice')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Add Deep stack' }));
  await waitFor(() => expect(addSharedChipStack).toHaveBeenCalledWith('sh1'));
  await fireEvent.press(screen.getByRole('button', { name: 'Dismiss Deep stack' }));
  await waitFor(() => expect(dismissChipStackShare).toHaveBeenCalledWith('sh1'));
});

test('each stack shows its standard buy-in on a badge, its chips, and a share icon', async () => {
  await render(<ChipToolScreen />);
  expect(await screen.findByText('Standard 20.00')).toBeTruthy();
  expect(screen.getByText('5 colours')).toBeTruthy();
  expect(screen.getAllByText('×10')).toHaveLength(2);
  expect(screen.getByRole('button', { name: 'Share $20 buy-in' })).toBeTruthy();
  expect(stackBadge([{ color: 'red', valueCents: 25 }])).toBe('Values only');
});

test('with no stacks, the empty card offers to save one', async () => {
  (listChipStacks as jest.Mock).mockResolvedValue([]);
  await render(<ChipToolScreen />);
  expect(await screen.findByText('No chip stacks yet')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: 'Save a new stack' })).toHaveLength(2);
});

/** Answers the next action sheet by choosing the option with this label. */
function chooseFromSheet(label: string) {
  jest
    .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
    .mockImplementationOnce((o, cb) => cb((o.options as string[]).indexOf(label)));
}

test('editing a stack shows a live preview, and Cancel goes back', async () => {
  await render(<ChipToolScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Edit $20 buy-in' }));
  expect(screen.getByText('Preview')).toBeTruthy();
  expect(screen.getByText('Standard stack')).toBeTruthy();
  expect(screen.getByText('20.00')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('Stack name'), 'Twenty');
  expect(screen.getByText('Twenty')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
  expect(await screen.findByText('$20 buy-in')).toBeTruthy();
});
