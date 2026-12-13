import { followUser, listFriends, searchUsers, sendFriendRequest } from '../people';
import { supabase } from '../../lib/supabase';

jest.mock('../../lib/supabase', () => ({
  supabase: { rpc: jest.fn(), from: jest.fn(), auth: { getUser: jest.fn().mockResolvedValue({ data: { user: { id: 'me' } }, error: null }) } },
}));
const rpc = supabase.rpc as jest.Mock;

beforeEach(() => rpc.mockReset());

test('searching for nothing does not call the database', async () => {
  expect(await searchUsers(' @ ')).toEqual([]);
  expect(rpc).not.toHaveBeenCalled();
});

test('search results are mapped to people', async () => {
  rpc.mockResolvedValue({ data: [{ id: 'u2', username: 'bob', display_name: 'Bob' }], error: null });
  expect(await searchUsers('bo')).toEqual([{ id: 'u2', username: 'bob', displayName: 'Bob' }]);
});

test('friend and follow requests return their status', async () => {
  rpc.mockResolvedValueOnce({ data: 'requested', error: null }).mockResolvedValueOnce({ data: 'pending', error: null });
  expect(await sendFriendRequest('u2')).toBe('requested');
  expect(await followUser('u2')).toBe('pending');
  expect(rpc).toHaveBeenCalledWith('follow_user', { p_user: 'u2' });
});

test('friends are the other person in each friendship, by name', async () => {
  (supabase.from as jest.Mock).mockReturnValue({
    select: () =>
      Promise.resolve({
        data: [
          { a: { id: 'me', username: 'me', display_name: 'Me' }, b: { id: 'z', username: 'zed', display_name: 'Zed' } },
          { a: { id: 'b', username: 'bob', display_name: 'Bob' }, b: { id: 'me', username: 'me', display_name: 'Me' } },
        ],
        error: null,
      }),
  });
  expect((await listFriends()).map((f) => f.username)).toEqual(['bob', 'zed']);
});
