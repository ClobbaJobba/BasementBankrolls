import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS, Share } from 'react-native';

import { answerDebtPayment, payDebt, remindDebt, setCreditLimit, type Debt } from '../../../api/debts';
import { promptMoney } from '../../../ui/promptMoney';
import { DebtScreen } from '../DebtScreen';
import { DebtsScreen } from '../DebtsScreen';
import { testDebt } from '../testDebt';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (p: string) => mockPush(p) },
  Stack: { Screen: () => null },
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({ id: 'g1', debtor: 'carol', creditor: 'sam' }),
}));
jest.mock('../../../lib/supabase', () => ({ supabase: {} }));
let mockMe = 'sam';
jest.mock('../../../lib/auth', () => ({ useAuth: () => ({ profile: { id: mockMe } }) }));
let mockDebts: Debt[] = [];
jest.mock('../../../api/debts', () => ({
  listDebts: () => Promise.resolve(mockDebts),
  listMyCreditLimits: () => Promise.resolve({ carol: 5000 }),
  setCreditLimit: jest.fn().mockResolvedValue(undefined),
  payDebt: jest.fn().mockResolvedValue(undefined),
  answerDebtPayment: jest.fn().mockResolvedValue(undefined),
  remindDebt: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../../../api/groups', () => ({
  getGroup: () => Promise.resolve({ id: 'g1', name: 'Friday crew', currency: 'USD' }),
  listGroupMembers: () =>
    Promise.resolve([
      { userId: 'sam', displayName: 'Sam' },
      { userId: 'carol', displayName: 'Carol' },
      { userId: 'jo', displayName: 'Jo' },
    ]),
}));
jest.mock('../../../api/guests', () => ({ listMyGuests: () => Promise.resolve([]) }));
jest.mock('../../../api/paymentAccounts', () => ({ getPaymentAccounts: jest.fn().mockResolvedValue(null) }));
jest.mock('../../../ui/promptMoney', () => ({ promptMoney: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  mockMe = 'sam';
  mockDebts = [testDebt()];
});

test('the host sees who owes, and how much credit is left', async () => {
  await render(<DebtsScreen />);
  expect(await screen.findByText(/^\$10.00 of \$50.00 credit left · since Dec/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'Carol, $40.00' }));
  expect(mockPush).toHaveBeenCalledWith('/group/g1/debt?debtor=carol&creditor=sam');
});

test('everyone starts with no credit, and the host gives some', async () => {
  (promptMoney as jest.Mock).mockResolvedValue(2500);
  await render(<DebtsScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Credit limit for Jo, No credit' }));
  await waitFor(() => expect(setCreditLimit).toHaveBeenCalledWith('g1', { userId: 'jo' }, 2500));
});

test('the host confirms a payment, and reminds', async () => {
  mockDebts = [testDebt({ payments: [{ batch: 'b1', cents: 1500, method: 'app', confirmed: false, at: '2026-12-12T00:00:00Z' }] })];
  const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  await render(<DebtScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Confirm $15.00' }));
  await waitFor(() => expect(answerDebtPayment).toHaveBeenCalledWith('b1', true));
  await fireEvent.press(screen.getByRole('button', { name: 'Remind' }));
  await waitFor(() => expect(share).toHaveBeenCalledWith({ message: 'Hi Carol, you still owe Sam $40.00 from Friday crew.' }));
  expect(remindDebt).toHaveBeenCalledWith('d1');
});

test('whoever owes marks part of it paid, and cannot forgive it', async () => {
  mockMe = 'carol';
  mockDebts = [testDebt({ mine: true, canClose: false })];
  (promptMoney as jest.Mock).mockResolvedValue(2000);
  jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockImplementation((_o, choose) => choose(1));
  await render(<DebtScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'I paid' }));
  await waitFor(() => expect(payDebt).toHaveBeenCalledWith('d1', 2000, 'app'));
  expect(screen.queryByRole('button', { name: 'Forgive' })).toBeNull();
});

test('paying someone without Venmo or Zelle still works with cash', async () => {
  mockMe = 'carol';
  mockDebts = [testDebt({ mine: true, canClose: false })];
  await render(<DebtScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: 'Pay Sam' }));
  expect(await screen.findByText(/Sam hasn’t added Venmo or Zelle yet/)).toBeTruthy();
  await fireEvent.press(screen.getByRole('button', { name: 'I paid $40.00' }));
  await waitFor(() => expect(payDebt).toHaveBeenCalledWith('d1', 4000, 'cash'));
});
