import { supabase } from '../lib/supabase';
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
  /** Always null now: friends are people who follow each other (no friend requests). */
  friendRequest: 'sent' | 'received' | null;
  /** Your follow of them: 'active', 'pending' (waiting for approval), or null. */
  following: 'active' | 'pending' | null;
  followsMe: boolean;
  friendsCount: number;
  followersCount: number;
  followingCount: number;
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
  /** People asking to follow your private profile. */
  follows: PersonSummary[];
}

/** People waiting for you: follow requests to your private profile. */
export async function listIncomingRequests(): Promise<IncomingRequests> {
  const me = await myUserId();
  const follows = await supabase
    .from('follows')
    .select('profiles!follows_follower_id_fkey(id, username, display_name, avatar_url)')
    .eq('followee_id', me)
    .eq('status', 'pending')
    .order('created_at');
  return { follows: unwrap(follows).flatMap((r) => person(r.profiles)) };
}

/** Someone you follow or who follows you; each direction is 'active', 'pending' or null. */
export interface MyPerson extends PersonSummary {
  iFollow: 'active' | 'pending' | null;
  followsMe: 'active' | 'pending' | null;
}

/** Everyone you follow (or asked to) and everyone who follows you (or asked to), by name. */
export async function listMyPeople(): Promise<MyPerson[]> {
  const rows = unwrap(await supabase.rpc('my_people'));
  return rows.map((r) => ({
    id: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarPath: r.avatar_url,
    iFollow: (r.i_follow as MyPerson['iFollow']) ?? null,
    followsMe: (r.follows_me as MyPerson['followsMe']) ?? null,
  }));
}

/** Someone in one of your groups you don't follow yet. */
export interface SuggestedPerson extends PersonSummary {
  groupName: string;
  sessionsTogether: number;
}

/** People in your groups you don't follow yet, most games with you first. */
export async function listSuggestedPeople(limit = 10): Promise<SuggestedPerson[]> {
  const rows = unwrap(await supabase.rpc('suggested_people', { p_limit: limit }));
  return rows.map((r) => ({
    id: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarPath: r.avatar_url,
    groupName: r.group_name,
    sessionsTogether: r.sessions_together,
  }));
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

/** Someone you may know: a friend of your friends, or someone from your groups. */
export interface PersonSuggestion extends PersonSummary {
  mutualCount: number;
  /** Up to two friends in common, by name. */
  mutualNames: string[];
  groupName: string | null;
  sessionsTogether: number;
}

/** Why someone is suggested, in a few words: "Friends with Ryan and Jess", "Plays in Friday Night". */
export function suggestionReason(p: Pick<PersonSuggestion, 'mutualCount' | 'mutualNames' | 'groupName'>): string | null {
  const [a, b] = p.mutualNames;
  if (p.mutualCount > 2 && a && b) return `Friends with ${a}, ${b} and ${p.mutualCount - 2} more`;
  if (p.mutualCount === 2 && a && b) return `Friends with ${a} and ${b}`;
  if (p.mutualCount >= 1 && a) return `Friends with ${a}`;
  if (p.groupName) return `Plays in ${p.groupName}`;
  return null;
}

/** Friends of your friends (most in common first), then people from your groups. */
export async function listPeopleYouMayKnow(limit = 12): Promise<PersonSuggestion[]> {
  const rows = unwrap(await supabase.rpc('people_you_may_know', { p_limit: limit }));
  return rows.map((r) => ({
    id: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarPath: r.avatar_url,
    mutualCount: r.mutual_count,
    mutualNames: r.mutual_names ?? [],
    groupName: r.group_name,
    sessionsTogether: r.sessions_together,
  }));
}

/** Someone found by search, with whether you follow them (or asked to) and whether they follow you. */
export interface FoundPerson extends PersonSummary {
  mutualCount: number;
  iFollow: 'active' | 'pending' | null;
  followsMe: boolean;
}

/** Search by the start of a username or any part of a name; friends, then people you follow, first. */
export async function findPeople(query: string): Promise<FoundPerson[]> {
  if (query.trim() === '') return [];
  const rows = unwrap(await supabase.rpc('find_people', { p_query: query }));
  return rows.map((r) => ({
    id: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarPath: r.avatar_url,
    mutualCount: r.mutual_count,
    iFollow: (r.follow_status as FoundPerson['iFollow']) ?? null,
    followsMe: r.follows_you,
  }));
}

/** ✕ on a suggestion: that person or group is never suggested to you again. */
export async function hideSuggestion(kind: 'person' | 'group', targetId: string): Promise<void> {
  unwrap(await supabase.rpc('hide_suggestion', { p_kind: kind, p_target: targetId }));
}

/** Whether other people can see you in their suggestions. */
export async function setSuggestMe(on: boolean): Promise<void> {
  unwrap(await supabase.rpc('set_suggest_me', { p_on: on }));
}
