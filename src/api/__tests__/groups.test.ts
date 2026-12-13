import { createGroup, inviteLink, joinGroup, listGroupMembers } from '../groups';
import { supabase } from '../../lib/supabase';

jest.mock('../../lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn(), auth: { getUser: jest.fn() } } }));
const rpc = supabase.rpc as jest.Mock;

beforeEach(() => rpc.mockReset());

test('createGroup calls create_group with the name and currency', async () => {
  rpc.mockResolvedValue({ data: { id: 'g1', name: 'Friday' }, error: null });
  await createGroup('Friday', 'CAD');
  expect(rpc).toHaveBeenCalledWith('create_group', { p_name: 'Friday', p_currency: 'CAD' });
});

test('a bad invite becomes an invalid_invite error', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'invalid_invite', code: 'P0001' } });
  await expect(joinGroup('nope')).rejects.toMatchObject({ code: 'invalid_invite' });
});

test('members are listed owner first, then admins, then members', async () => {
  const order = jest.fn().mockResolvedValue({
    data: [
      { user_id: 'm', role: 'member', created_at: '1', profiles: { username: 'm', display_name: 'M', avatar_url: null } },
      { user_id: 'o', role: 'owner', created_at: '2', profiles: { username: 'o', display_name: 'O', avatar_url: null } },
      { user_id: 'a', role: 'admin', created_at: '3', profiles: { username: 'a', display_name: 'A', avatar_url: null } },
    ],
    error: null,
  });
  (supabase.from as jest.Mock).mockReturnValue({ select: () => ({ eq: () => ({ order }) }) });
  const members = await listGroupMembers('g1');
  expect(members.map((m) => m.role)).toEqual(['owner', 'admin', 'member']);
});

test('invite links open the app join screen', () => {
  expect(inviteLink('abc123')).toBe('basementbankrolls://join/abc123');
});
