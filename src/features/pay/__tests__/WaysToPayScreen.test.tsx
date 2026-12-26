import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { getPaymentAccounts, setPaymentAccounts } from '../../../api/paymentAccounts';
import { ApiError } from '../../../api/rpc';
import { WaysToPayScreen } from '../WaysToPayScreen';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: () => mockBack() },
  Stack: { Screen: ({ options }: { options: { headerRight?: () => unknown } }) => options.headerRight?.() ?? null },
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: 'me' } }) }));
jest.mock('../../../api/paymentAccounts', () => ({ getPaymentAccounts: jest.fn(), setPaymentAccounts: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  (setPaymentAccounts as jest.Mock).mockResolvedValue(undefined);
});

test('adding both for the first time', async () => {
  (getPaymentAccounts as jest.Mock).mockResolvedValue(null);
  await render(<WaysToPayScreen />);
  await fireEvent.changeText(await screen.findByLabelText('Venmo'), '@me-example');
  await fireEvent.changeText(screen.getByLabelText('Zelle'), 'me@example.com');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
  expect(setPaymentAccounts).toHaveBeenCalledWith('@me-example', 'me@example.com');
});

test('a bad Zelle says so under its box and stays on the page', async () => {
  (getPaymentAccounts as jest.Mock).mockResolvedValue({ venmo: 'me-example', zelle: '5550100142' });
  (setPaymentAccounts as jest.Mock).mockRejectedValue(new ApiError('invalid_zelle'));
  await render(<WaysToPayScreen />);
  expect((await screen.findByLabelText('Zelle')).props.defaultValue).toBe('(555) 010-0142');
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText('Zelle'), '555');
  await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
  expect(await screen.findByText('Enter an email, or a US phone number with its area code.')).toBeTruthy();
  expect(mockBack).not.toHaveBeenCalled();
});
