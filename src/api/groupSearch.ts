import { supabase } from '../lib/supabase';
import { unwrap } from './rpc';

/** How you're connected to a public group: friends who play there, friends who follow it, friends of friends who play. */
export interface GroupTies {
  friendsPlaying: number;
  playingNames: string[];
  friendsFollowing: number;
  followingNames: string[];
  friendsOfFriends: number;
  /** The friend most of those friends of friends know. */
  viaName: string | null;
}

/** A public group in search results or suggestions. */
export interface FoundGroup extends GroupTies {
  id: string;
  name: string;
  avatarPath: string | null;
  players: number;
  followers: number;
  following: boolean;
  isMember: boolean;
}

/** A suggested group, with its latest public night for the feed's card. */
export interface GroupSuggestion extends FoundGroup {
  latest: { sessionId: string; title: string | null; photoPath: string | null } | null;
}

const NO_TIES: GroupTies = { friendsPlaying: 0, playingNames: [], friendsFollowing: 0, followingNames: [], friendsOfFriends: 0, viaName: null };

/** "Ryan and Jess", "Ryan, Jess and 3 more". */
function namesText(names: string[], count: number): string {
  const [a, b] = names;
  if (count > 2 && a && b) return `${a}, ${b} and ${count - 2} more`;
  if (count === 2 && a && b) return `${a} and ${b}`;
  return a ?? '';
}

/** Why a group is shown, in a few words: "Ryan and Jess play here", "Sam follows this group", "3 friends of Ryan play here". */
export function groupReason(t: GroupTies): string | null {
  if (t.friendsPlaying > 0) return `${namesText(t.playingNames, t.friendsPlaying)} ${t.friendsPlaying === 1 ? 'plays' : 'play'} here`;
  if (t.friendsFollowing > 0) return `${namesText(t.followingNames, t.friendsFollowing)} ${t.friendsFollowing === 1 ? 'follows' : 'follow'} this group`;
  if (t.friendsOfFriends > 0 && t.viaName) {
    return `${t.friendsOfFriends} ${t.friendsOfFriends === 1 ? 'friend' : 'friends'} of ${t.viaName} ${t.friendsOfFriends === 1 ? 'plays' : 'play'} here`;
  }
  return null;
}

/** Closest ties first: 0 friends play, 1 friends follow, 2 friends of friends, 3 none. */
export function tieRank(t: GroupTies): number {
  if (t.friendsPlaying > 0) return 0;
  if (t.friendsFollowing > 0) return 1;
  if (t.friendsOfFriends > 0) return 2;
  return 3;
}

/** "14 players · 86 followers". */
export function groupCounts(g: Pick<FoundGroup, 'players' | 'followers'>): string {
  return `${g.players} ${g.players === 1 ? 'player' : 'players'} · ${g.followers} ${g.followers === 1 ? 'follower' : 'followers'}`;
}

/** Public groups your friends play in, then ones they follow, then ones friends of friends play in. */
export async function listSuggestedGroups(limit = 10): Promise<GroupSuggestion[]> {
  const rows = unwrap(await supabase.rpc('suggested_groups', { p_limit: limit }));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    avatarPath: r.avatar_url,
    players: r.players,
    followers: r.followers,
    following: false,
    isMember: false,
    friendsPlaying: r.friends_playing,
    playingNames: r.playing_names ?? [],
    friendsFollowing: r.friends_following,
    followingNames: r.following_names ?? [],
    friendsOfFriends: r.friends_of_friends,
    viaName: r.via_name,
    latest: r.latest_session_id ? { sessionId: r.latest_session_id, title: r.latest_title, photoPath: r.latest_photo_path } : null,
  }));
}

/** Public groups by name (search_groups), with how you're tied to each; groups with your friends in them first. */
export async function searchGroups(query: string): Promise<FoundGroup[]> {
  if (query.trim() === '') return [];
  const found = unwrap(await supabase.rpc('search_groups', { p_query: query }));
  if (found.length === 0) return [];
  const ties = unwrap(await supabase.rpc('group_ties', { p_groups: found.map((g) => g.id) }));
  const byId = new Map(ties.map((t) => [t.group_id, t]));
  const groups = found.map((g, i) => {
    const t = byId.get(g.id);
    return {
      order: i,
      group: {
        id: g.id,
        name: g.name,
        avatarPath: g.avatar_url,
        players: g.players,
        followers: g.followers,
        following: g.following,
        isMember: t?.is_member ?? false,
        ...(t
          ? {
              friendsPlaying: t.friends_playing,
              playingNames: t.playing_names ?? [],
              friendsFollowing: t.friends_following,
              followingNames: t.following_names ?? [],
              friendsOfFriends: t.friends_of_friends,
              viaName: t.via_name,
            }
          : NO_TIES),
      },
    };
  });
  // Yours first, then closest ties; otherwise search_groups' order (most followed).
  return groups
    .sort((a, b) => Number(b.group.isMember) - Number(a.group.isMember) || tieRank(a.group) - tieRank(b.group) || a.order - b.order)
    .map((g) => g.group);
}
