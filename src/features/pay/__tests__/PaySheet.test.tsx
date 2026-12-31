import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

import { PaySheet, paidWays } from '../PaySheet';

const onPaid = jest.fn();
const onClose = jest.fn();
const sheet = (over: Partial<Parameters<typeof PaySheet>[0]> = {}) => (
  <PaySheet title="How did you pay Sam?" cents={4000} currency="USD" detail="For Friday" ways={paidWays(4000, 'USD', onPaid)} onClose={onClose} {...over} />
);

beforeEach(() => {
  jest.clearAllMocks();
  onPaid.mockResolvedValue(null);
});

test('saying how you paid records it, and opens nothing', async () => {
  const open = jest.spyOn(Linking, 'openURL');
  await render(sheet());
  expect(screen.queryByText(/Venmo|Zelle/)).toBeNull();
  await fireEvent.press(screen.getByRole('button', { name: 'I paid $40.00' }));
  await waitFor(() => expect(onPaid).toHaveBeenCalledWith('app'));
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
  await fireEvent.press(screen.getByRole('radio', { name: 'Cash or another way' }));
  await fireEvent.press(screen.getByRole('button', { name: 'I paid $40.00' }));
  expect(await screen.findByText('Check your connection and try again.')).toBeTruthy();
  expect(onPaid).toHaveBeenCalledWith('cash');
  expect(onClose).not.toHaveBeenCalled();
});

test('one way can leave the sheet open', async () => {
  const onPick = jest.fn().mockResolvedValueOnce('').mockResolvedValueOnce(null);
  await render(sheet({ title: 'Buy in', ways: [{ key: 'owed', title: 'Credit', detail: 'Later', button: 'On credit', onPick }] }));
  await fireEvent.press(screen.getByRole('button', { name: 'On credit' }));
  expect(onClose).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'On credit' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
});
