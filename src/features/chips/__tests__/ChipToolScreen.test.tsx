import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { addSharedChipStack, listChipStacks, listChipStackShares, saveChipStack } from '../../../api/chipStacks';
import { ChipToolScreen, describeStack, formatAmount, rowCents } from '../ChipToolScreen';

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
  expect(describeStack(STARTER)).toBe('White 0.10 · Black 0.20 · Red 0.50 · Blue 1.00 · Green 5.00\nStandard stack 20.00');
});

test('saved stacks are listed, and a new one can be saved', async () => {
  await render(<ChipToolScreen />);
  expect(await screen.findByText('$20 buy-in')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Save a new stack' }));
  await fireEvent.changeText(screen.getByLabelText('Stack name'), 'Big game');
  await fireEvent.changeText(screen.getByLabelText('White value'), '1');
  await fireEvent.changeText(screen.getByLabelText('In standard stack'), '20');
  expect(screen.getByText('Standard stack: 20.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Save stack' }));
  await waitFor(() => expect(saveChipStack).toHaveBeenCalledWith(null, 'Big game', [{ color: 'white', valueCents: 100, standardCount: 20 }]));
});

test('a row is its value times its count', () => {
  expect(rowCents({ value: '0.25', count: '8' })).toBe(200);
  expect(rowCents({ value: '0.25', count: '' })).toBe(0);
  expect(rowCents({ value: 'abc', count: '3' })).toBe(0);
  expect(formatAmount(125050)).toBe('1,250.50');
});

test('counting chips adds up the stack', async () => {
  await render(<ChipToolScreen />);
  expect(screen.getByLabelText('Stack total 0.00')).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText('White count'), '8');
  await fireEvent.changeText(screen.getByLabelText('Red count'), '3');
  await fireEvent.changeText(screen.getByLabelText('Blue value'), '2');
  await fireEvent.changeText(screen.getByLabelText('Blue count'), '1');
  expect(screen.getByLabelText('Stack total 7.00')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Clear counts' }));
  expect(screen.getByLabelText('Stack total 0.00')).toBeTruthy();
});

test('stacks friends share wait at the top, showing who created them', async () => {
  (listChipStackShares as jest.Mock).mockResolvedValue([
    { id: 'sh1', fromName: 'Bob', stack: { id: 'cs7', name: 'Deep stack', chips: STARTER, createdByName: 'Alice' } },
  ]);
  await render(<ChipToolScreen />);
  expect(await screen.findByText('Deep stack')).toBeTruthy();
  expect(screen.getByText('Created by Alice')).toBeTruthy();
  expect(screen.getByText('Sent by Bob')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Add' }));
  await waitFor(() => expect(addSharedChipStack).toHaveBeenCalledWith('sh1'));
});
