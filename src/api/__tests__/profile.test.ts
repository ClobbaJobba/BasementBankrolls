import { claimUsername, getMyProfile } from '../profile';
import { supabase } from '../../lib/supabase';

jest.mock('../../lib/supabase', () => ({
  supabase: { rpc: jest.fn(), from: jest.fn(), auth: { getUser: jest.fn() } },
}));

const rpc = supabase.rpc as jest.Mock;

describe('claimUsername', () => {
  beforeEach(() => rpc.mockReset());

  test('calls the claim_username database function and returns the profile', async () => {
    rpc.mockResolvedValue({ data: { id: 'u1', username: 'lucas', display_name: 'Lucas' }, error: null });
    await expect(claimUsername('Lucas', 'Lucas')).resolves.toMatchObject({ username: 'lucas' });
    expect(rpc).toHaveBeenCalledWith('claim_username', { p_username: 'Lucas', p_display_name: 'Lucas' });
  });

  test('turns a taken username into a username_taken error', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'username_taken', code: 'P0001' } });
    await expect(claimUsername('lucas', 'Lucas')).rejects.toMatchObject({ code: 'username_taken' });
  });
});

describe('getMyProfile', () => {
  test('returns null when the user has no profile yet', async () => {
    (supabase.auth.getUser as jest.Mock).mockResolvedValue({ data: { user: { id: 'u1' } }, error: null });
    const maybeSingle = jest.fn().mockResolvedValue({ data: null, error: null });
    (supabase.from as jest.Mock).mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle }) }) });
    await expect(getMyProfile()).resolves.toBeNull();
  });
});
