import { supabase } from '../../lib/supabase';
import { groupCounts, groupReason, listSuggestedGroups, searchGroups } from '../groupSearch';

jest.mock('../../lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
const rpc = supabase.rpc as jest.Mock;
beforeEach(() => rpc.mockReset());

const none = { friendsPlaying: 0, playingNames: [], friendsFollowing: 0, followingNames: [], friendsOfFriends: 0, viaName: null };

test('reasons, closest tie first', () => {
  expect(groupReason({ ...none, friendsPlaying: 2, playingNames: ['Ryan', 'Jess'], friendsFollowing: 1, followingNames: ['Sam'] })).toBe('Ryan and Jess play here');
  expect(groupReason({ ...none, friendsPlaying: 1, playingNames: ['Ryan'] })).toBe('Ryan plays here');
  expect(groupReason({ ...none, friendsFollowing: 1, followingNames: ['Sam'] })).toBe('Sam follows this group');
  expect(groupReason({ ...none, friendsOfFriends: 2, viaName: 'Jess' })).toBe('2 friends of Jess play here');
  expect(groupReason(none)).toBeNull();
  expect(groupCounts({ players: 1, followers: 86 })).toBe('1 player · 86 followers');
});

test('search puts your groups and closest ties first, keeping search_groups order otherwise', async () => {
  rpc.mockImplementation((name: string) =>
    Promise.resolve(
      name === 'search_groups'
        ? {
            data: [
              { id: 'g1', name: 'Full House', avatar_url: null, followers: 90, players: 10, following: false },
              { id: 'g2', name: 'Chapter House', avatar_url: null, followers: 80, players: 14, following: false },
              { id: 'g3', name: 'River House', avatar_url: null, followers: 12, players: 9, following: true },
            ],
            error: null,
          }
        : {
            data: [
              { group_id: 'g2', is_member: false, friends_playing: 2, playing_names: ['Ryan', 'Jess'], friends_following: 0, following_names: [], friends_of_friends: 0, via_name: null },
              { group_id: 'g3', is_member: true, friends_playing: 0, playing_names: [], friends_following: 0, following_names: [], friends_of_friends: 0, via_name: null },
            ],
            error: null,
          },
    ),
  );
  const found = await searchGroups('house');
  expect(found.map((g) => g.name)).toEqual(['River House', 'Chapter House', 'Full House']);
  expect(rpc).toHaveBeenCalledWith('group_ties', { p_groups: ['g1', 'g2', 'g3'] });
  expect(found[2]).toMatchObject({ isMember: false, friendsPlaying: 0 });
});

test('searching for nothing does not call the database', async () => {
  expect(await searchGroups('  ')).toEqual([]);
  expect(rpc).not.toHaveBeenCalled();
});

test('suggestions carry their latest night', async () => {
  rpc.mockResolvedValue({
    data: [
      {
        id: 'g1', name: 'Chapter', avatar_url: null, players: 14, followers: 86, friends_playing: 1, playing_names: ['Ryan'],
        friends_following: 0, following_names: [], friends_of_friends: 0, via_name: null,
        latest_session_id: 's1', latest_title: 'Quad nines', latest_photo_path: 's1/p.jpg',
      },
    ],
    error: null,
  });
  const [g] = await listSuggestedGroups(3);
  expect(rpc).toHaveBeenCalledWith('suggested_groups', { p_limit: 3 });
  expect(g.latest).toEqual({ sessionId: 's1', title: 'Quad nines', photoPath: 's1/p.jpg' });
});
