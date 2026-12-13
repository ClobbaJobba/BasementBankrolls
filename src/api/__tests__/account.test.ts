import { blockUser, deleteAccount, reportUser } from '../account';
import { supabase } from '../../lib/supabase';

jest.mock('../../lib/supabase', () => ({ supabase: { rpc: jest.fn(), functions: { invoke: jest.fn() } } }));
const rpc = supabase.rpc as jest.Mock;
const invoke = supabase.functions.invoke as jest.Mock;

test('deleteAccount sends the Apple code to the delete-account function', async () => {
  invoke.mockResolvedValue({ data: { deleted: true }, error: null });
  await deleteAccount('code1');
  expect(invoke).toHaveBeenCalledWith('delete-account', { body: { authorizationCode: 'code1' } });
});

test('a failed delete throws', async () => {
  invoke.mockResolvedValue({ data: null, error: { message: 'boom' } });
  await expect(deleteAccount('code1')).rejects.toMatchObject({ code: 'delete_failed' });
});

test('block and report call their database functions', async () => {
  rpc.mockResolvedValue({ data: null, error: null });
  await blockUser('u2');
  await reportUser('u2', 'Rude');
  expect(rpc).toHaveBeenCalledWith('block_user', { p_user: 'u2' });
  expect(rpc).toHaveBeenCalledWith('report_user', { p_user: 'u2', p_reason: 'Rude' });
});

test('deleteAccount without an Apple code sends an empty body', async () => {
  invoke.mockResolvedValue({ data: { deleted: true }, error: null });
  await deleteAccount();
  expect(invoke).toHaveBeenCalledWith('delete-account', { body: {} });
});
