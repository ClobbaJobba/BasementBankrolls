import { followUser, listFriends, listMyPeople, listSuggestedPeople, searchUsers } from '../people';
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

test('follow requests return their status', async () => {
  rpc.mockResolvedValueOnce({ data: 'pending', error: null });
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

test('my people carry both directions of following', async () => {
  rpc.mockResolvedValue({
    data: [{ user_id: 'u2', username: 'bob', display_name: 'Bob', avatar_url: null, i_follow: 'active', follows_me: null }],
    error: null,
  });
  expect(await listMyPeople()).toEqual([{ id: 'u2', username: 'bob', displayName: 'Bob', avatarPath: null, iFollow: 'active', followsMe: null }]);
  expect(rpc).toHaveBeenCalledWith('my_people');
});

test('suggested people come with the group you share and games together', async () => {
  rpc.mockResolvedValue({
    data: [{ user_id: 'u3', username: 'sam', display_name: 'Sam', avatar_url: null, group_name: 'Friday', sessions_together: 6 }],
    error: null,
  });
  expect(await listSuggestedPeople(5)).toEqual([{ id: 'u3', username: 'sam', displayName: 'Sam', avatarPath: null, groupName: 'Friday', sessionsTogether: 6 }]);
  expect(rpc).toHaveBeenCalledWith('suggested_people', { p_limit: 5 });
});

test('suggestion reasons name up to two friends in common, else the group', () => {
  const { suggestionReason } = jest.requireActual('../people') as typeof import('../people');
  expect(suggestionReason({ mutualCount: 3, mutualNames: ['Ryan', 'Jess'], groupName: null })).toBe('Friends with Ryan, Jess and 1 more');
  expect(suggestionReason({ mutualCount: 1, mutualNames: ['Sam'], groupName: 'Friday' })).toBe('Friends with Sam');
  expect(suggestionReason({ mutualCount: 0, mutualNames: [], groupName: 'Friday' })).toBe('Plays in Friday');
});
