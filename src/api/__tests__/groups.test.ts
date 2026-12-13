import { addGroupMember, createGroup, inviteLink, listGroupMembers, requestToJoin } from '../groups';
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
  await expect(requestToJoin('nope')).rejects.toMatchObject({ code: 'invalid_invite' });
});

test('opening an invite link sends a request', async () => {
  rpc.mockResolvedValue({ data: [{ group_id: 'g1', group_name: 'Friday', status: 'requested' }], error: null });
  expect(await requestToJoin('tok')).toEqual({ groupId: 'g1', groupName: 'Friday', status: 'requested' });
  expect(rpc).toHaveBeenCalledWith('request_to_join', { p_token: 'tok' });
});

test('adding by username calls add_group_member', async () => {
  rpc.mockResolvedValue({ data: {}, error: null });
  await addGroupMember('g1', 'erin');
  expect(rpc).toHaveBeenCalledWith('add_group_member', { p_group: 'g1', p_username: 'erin' });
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
