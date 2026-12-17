import { supabase } from '../lib/supabase';
import type { OtherPlayer } from './feed';
import { addKnownErrors, toApiError, unwrap } from './rpc';

addKnownErrors(['invalid_user', 'no_request', 'invalid_setting', 'invalid_bio']);

/** The longest bio allowed (the database checks this too). */
export const BIO_MAX = 160;

export interface PersonSummary {
  id: string;
  username: string;
  displayName: string;
  /** Their profile picture's path (see avatarUrl), if they have one. */
  avatarPath?: string | null;
}

/** What you can see on someone's profile (worked out by the database). */
export type ProfileAccess = 'full' | 'follower' | 'none';

export interface ProfileView extends PersonSummary {
  avatarUrl: string | null;
  /** A short line about themselves, or null. Shown to anyone who can open the profile. */
  bio: string | null;
  visibility: 'private' | 'public';
  isMe: boolean;
  access: ProfileAccess;
  isFriend: boolean;
  /** A friend request between you: 'sent' by you, 'received' from them, or null. */
  friendRequest: 'sent' | 'received' | null;
  /** Your follow of them: 'active', 'pending' (waiting for approval), or null. */
  following: 'active' | 'pending' | null;
  followsMe: boolean;
  friendsCount: number;
  followersCount: number;
  followingCount: number;
}

/** One session on a profile. Fields the viewer isn't allowed to see are null or empty. */
export interface ProfileSession {
  /** Only set if you're in that group, or it's your own log (so you can open it). */
  sessionId: string | null;
  /** The session's (or personal log's) name. */
  name: string | null;
  /** The group it was played in; null for a personal log. */
  groupName: string | null;
  isPersonal: boolean;
  currency: string;
  startedAt: string;
  endedAt: string | null;
  /** Their result per game type, in cents. */
  results: Record<string, number>;
  /** Each game's extra details, e.g. poker's { buyInCents, cashOutCents }. */
  details: Record<string, Record<string, number | null>>;
  /** Everyone else at the table; named only for group members and friends, else "Unknown Player N". */
  others: OtherPlayer[];
  playerCount: number;
}

export interface ProfileTotalRow {
  currency: string;
  game_kind: string;
  result_cents: number;
}

/** One of someone's results, as their profile's Stats view needs it. */
export interface ProfileResultRow {
  session_id: string;
  is_personal: boolean;
  currency: string;
  game_kind: string;
  started_at: string;
  ended_at: string;
  result_cents: number;
  stake_cents: number;
  rebuys: number;
}

/** Sets your bio (blank clears it). Returns what was saved. */
export async function setBio(bio: string): Promise<string | null> {
  return unwrap(await supabase.rpc('set_bio', { p_bio: bio }));
}

async function myUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw toApiError(error ?? { message: 'not_signed_in' });
  return data.user.id;
}

export async function searchUsers(query: string): Promise<PersonSummary[]> {
  if (query.replace(/[^A-Za-z0-9_]/g, '') === '') return [];
  const rows = unwrap(await supabase.rpc('search_users', { p_query: query }));
  return rows.map((r) => ({ id: r.id, username: r.username, displayName: r.display_name }));
}

export async function getProfileView(userId: string): Promise<ProfileView> {
  return unwrap(await supabase.rpc('profile_view', { p_user: userId })) as unknown as ProfileView;
}

export async function getProfileTotals(userId: string): Promise<ProfileTotalRow[]> {
  return unwrap(await supabase.rpc('profile_totals', { p_user: userId }));
}

/**
 * Someone's results with stakes, one row per finished session and game type, oldest first,
 * for their profile's Stats view. Empty when you can't see their results.
 */
export async function getProfileResults(userId: string): Promise<ProfileResultRow[]> {
  return unwrap(await supabase.rpc('profile_results', { p_user: userId }));
}

export async function getProfileSessions(userId: string): Promise<ProfileSession[]> {
  return unwrap(await supabase.rpc('profile_sessions', { p_user: userId })) as unknown as ProfileSession[];
}

/** Returns 'requested', or 'friends' if they had already asked you. */
export async function sendFriendRequest(userId: string): Promise<'requested' | 'friends'> {
  return unwrap(await supabase.rpc('send_friend_request', { p_user: userId })) as 'requested' | 'friends';
}

export async function respondFriendRequest(fromUserId: string, accept: boolean): Promise<void> {
  unwrap(await supabase.rpc('respond_friend_request', { p_from: fromUserId, p_accept: accept }));
}

export async function cancelFriendRequest(toUserId: string): Promise<void> {
  unwrap(await supabase.rpc('cancel_friend_request', { p_to: toUserId }));
}

export async function removeFriend(userId: string): Promise<void> {
  unwrap(await supabase.rpc('remove_friend', { p_user: userId }));
}

/** Returns 'active' (public profile) or 'pending' (private: they approve first). */
export async function followUser(userId: string): Promise<'active' | 'pending'> {
  return unwrap(await supabase.rpc('follow_user', { p_user: userId })) as 'active' | 'pending';
}

export async function unfollowUser(userId: string): Promise<void> {
  unwrap(await supabase.rpc('unfollow_user', { p_user: userId }));
}

export async function respondFollowRequest(followerId: string, accept: boolean): Promise<void> {
  unwrap(await supabase.rpc('respond_follow_request', { p_follower: followerId, p_accept: accept }));
}

export async function removeFollower(followerId: string): Promise<void> {
  unwrap(await supabase.rpc('remove_follower', { p_follower: followerId }));
}

export async function setProfileVisibility(visibility: 'private' | 'public'): Promise<void> {
  unwrap(await supabase.rpc('set_profile_visibility', { p_visibility: visibility }));
}


type ProfileJoin = { id: string; username: string; display_name: string; avatar_url: string | null } | null;
const person = (p: ProfileJoin): PersonSummary[] =>
  p ? [{ id: p.id, username: p.username, displayName: p.display_name, avatarPath: p.avatar_url }] : [];

export interface IncomingRequests {
  friends: PersonSummary[];
  follows: PersonSummary[];
}

/** People waiting for you: friend requests to you, and follow requests to your private profile. */
export async function listIncomingRequests(): Promise<IncomingRequests> {
  const me = await myUserId();
  const [friends, follows] = await Promise.all([
    supabase
      .from('friend_requests')
      .select('profiles!friend_requests_from_id_fkey(id, username, display_name, avatar_url)')
      .eq('to_id', me)
      .order('created_at'),
    supabase
      .from('follows')
      .select('profiles!follows_follower_id_fkey(id, username, display_name, avatar_url)')
      .eq('followee_id', me)
      .eq('status', 'pending')
      .order('created_at'),
  ]);
  return {
    friends: unwrap(friends).flatMap((r) => person(r.profiles)),
    follows: unwrap(follows).flatMap((r) => person(r.profiles)),
  };
}

/** Your friends, by name. */
export async function listFriends(): Promise<PersonSummary[]> {
  const me = await myUserId();
  const rows = unwrap(
    await supabase
      .from('friendships')
      .select('a:profiles!friendships_user_a_fkey(id, username, display_name, avatar_url), b:profiles!friendships_user_b_fkey(id, username, display_name, avatar_url)'),
  );
  return rows
    .flatMap((r) => person(r.a?.id === me ? r.b : r.a))
    .sort((x, y) => x.displayName.localeCompare(y.displayName));
}
