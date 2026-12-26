import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import { Linking } from 'react-native';

import { getPaymentAccounts } from '../../../api/paymentAccounts';
import { PaySheet } from '../PaySheet';

jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../api/paymentAccounts', () => ({ getPaymentAccounts: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn().mockResolvedValue(true) }));

const accounts = getPaymentAccounts as jest.Mock;
const onPaid = jest.fn();
const onClose = jest.fn();
const sheet = (over: Partial<Parameters<typeof PaySheet>[0]> = {}) => (
  <PaySheet payeeId="sam" payeeName="Sam" cents={4000} currency="USD" detail="For Friday" onPaid={onPaid} onClose={onClose} {...over} />
);

beforeEach(() => {
  jest.clearAllMocks();
  onPaid.mockResolvedValue(null);
  accounts.mockResolvedValue({ venmo: 'sam-example', zelle: '5550100142' });
});

test('without the Venmo app it opens the website instead', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockRejectedValueOnce(new Error('no app')).mockResolvedValueOnce(undefined);
  await render(sheet());
  await fireEvent.press(await screen.findByRole('button', { name: 'Pay $40.00 with Venmo' }));
  await waitFor(() => expect(open).toHaveBeenLastCalledWith(expect.stringMatching(/^https:\/\/venmo\.com\/sam-example\?/)));
  expect(await screen.findByText('Did it go through?')).toBeTruthy();
  open.mockRestore();
});

test('saying you did not pay records nothing', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(sheet());
  await fireEvent.press(await screen.findByRole('button', { name: 'Pay $40.00 with Venmo' }));
  await fireEvent.press(await screen.findByRole('button', { name: 'I didn’t pay' }));
  expect(onClose).toHaveBeenCalled();
  expect(onPaid).not.toHaveBeenCalled();
  open.mockRestore();
});

test('Zelle details can be copied, the phone number as plain digits', async () => {
  await render(sheet());
  await fireEvent.press(await screen.findByRole('radio', { name: 'Zelle' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Show the Zelle details' }));
  expect(screen.getByText('(555) 010-0142')).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Copy send to' }));
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith('5550100142');
  await fireEvent.press(screen.getByRole('button', { name: 'Copy amount' }));
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith('40.00');
  await fireEvent.press(screen.getByRole('button', { name: 'Yes, I paid' }));
  await waitFor(() => expect(onPaid).toHaveBeenCalledWith('app', 'zelle'));
});

test('stays open and says why when it cannot be saved', async () => {
  onPaid.mockResolvedValue('Check your connection and try again.');
  await render(sheet());
  await fireEvent.press(await screen.findByRole('radio', { name: 'Cash or another way' }));
  await fireEvent.press(screen.getByRole('button', { name: 'I paid $40.00' }));
  expect(await screen.findByText('Check your connection and try again.')).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
});

test('games in another currency, and guests, only get cash', async () => {
  await render(sheet({ currency: 'EUR' }));
  expect(await screen.findByRole('radio', { name: 'Cash or another way' })).toBeTruthy();
  expect(screen.queryByRole('radio', { name: 'Venmo' })).toBeNull();
  accounts.mockClear();
  await screen.rerender(sheet({ payeeId: null }));
  await waitFor(() => expect(screen.queryByRole('radio', { name: 'Venmo' })).toBeNull());
  expect(accounts).not.toHaveBeenCalled();
});

test('other ways replace cash, and one can leave the sheet open', async () => {
  const onPick = jest.fn().mockResolvedValueOnce('').mockResolvedValueOnce(null);
  await render(sheet({ title: 'Buy in', others: [{ key: 'owed', title: 'Credit', detail: 'Later', button: 'On credit', onPick }] }));
  expect(await screen.findByText('Buy in')).toBeTruthy();
  expect(screen.queryByRole('radio', { name: 'Cash or another way' })).toBeNull();
  await fireEvent.press(screen.getByRole('radio', { name: 'Credit' }));
  await fireEvent.press(screen.getByRole('button', { name: 'On credit' }));
  expect(onClose).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole('button', { name: 'On credit' }));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(onPaid).not.toHaveBeenCalled();
});
