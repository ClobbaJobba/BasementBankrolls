import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { PaySheet } from '../PaySheet';

const onPaid = jest.fn();
const onClose = jest.fn();
const sheet = (over: Partial<Parameters<typeof PaySheet>[0]> = {}) => (
  <PaySheet title="Pay Sam" cents={4000} currency="USD" detail="For Friday" onPaid={onPaid} onClose={onClose} {...over} />
);

beforeEach(() => {
  jest.clearAllMocks();
  onPaid.mockResolvedValue(null);
});

test('saying you paid records it without asking how, and opens nothing', async () => {
  const open = jest.spyOn(Linking, 'openURL');
  await render(sheet());
  expect(screen.queryByText(/Venmo|Zelle|cash|app/i)).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'I paid $40.00' }));
  await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
  expect(onClose).toHaveBeenCalled();
  expect(open).not.toHaveBeenCalled();
  open.mockRestore();
});

test('cancelling records nothing', async () => {
  await render(sheet());
  await fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));
  expect(onClose).toHaveBeenCalled();
  expect(onPaid).not.toHaveBeenCalled();
});

test('stays open and says why when it cannot be saved', async () => {
  onPaid.mockResolvedValue('Check your connection and try again.');
  await render(sheet());
  await fireEvent.press(screen.getByRole('button', { name: 'I paid $40.00' }));
  expect(await screen.findByText('Check your connection and try again.')).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});

test('the other choice can leave the sheet open', async () => {
  const onPick = jest.fn().mockResolvedValueOnce('').mockResolvedValueOnce(null);
  await render(sheet({ title: 'Buy in', other: { button: 'On credit', onPick } }));
  await fireEvent.press(screen.getByRole('button', { name: 'On credit' }));
  expect(onClose).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'On credit' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});
