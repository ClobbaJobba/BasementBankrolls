import { supabase } from '../../lib/supabase';
import { addBuyIn, changeBank, setBuyInPaidBy, setCashOutPaid, setSessionCredit } from '../poker_cash/api';

jest.mock('../../lib/supabase', () => ({ supabase: { rpc: jest.fn().mockResolvedValue({ data: null, error: null }) } }));
const rpc = supabase.rpc as jest.Mock;

test('paid is saved as the kind the bank has to confirm', async () => {
  await addBuyIn('p1', 2000, null, 'paid');
  expect(rpc).toHaveBeenLastCalledWith('add_buy_in', { p_player: 'p1', p_amount_cents: 2000, p_paid_by: 'app' });
  await setBuyInPaidBy('b1', 'owed');
  expect(rpc).toHaveBeenLastCalledWith('set_buy_in_paid_by', { p_buy_in: 'b1', p_paid_by: 'owed' });
  await changeBank('s1', { to: 'u2', cents: 500, sent: true, makeHost: false });
  expect(rpc).toHaveBeenLastCalledWith('change_bank', { p_session: 's1', p_to: 'u2', p_amount_cents: 500, p_via: 'app' });
});

test('a payout is marked or not, and credit is on or off', async () => {
  await setCashOutPaid('p1', true);
  expect(rpc).toHaveBeenLastCalledWith('set_cash_out_paid', { p_player: 'p1', p_app_cents: 0 });
  await setCashOutPaid('p1', false);
  expect(rpc).toHaveBeenLastCalledWith('set_cash_out_paid', { p_player: 'p1', p_app_cents: null });
  await setSessionCredit('s1', false);
  expect(rpc).toHaveBeenLastCalledWith('set_session_payments', { p_session: 's1', p_payments: ['cash', 'app'] });
});
