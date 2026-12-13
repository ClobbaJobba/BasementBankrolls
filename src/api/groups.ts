import { supabase } from '../lib/supabase';
import { addKnownErrors, toApiError, unwrap } from './rpc';
import type { Group, GroupMember, GroupRole, SessionStarters } from './types';

addKnownErrors(['invalid_group_name', 'invalid_currency', 'invalid_invite', 'invalid_setting', 'not_a_member', 'no_request', 'invalid_user']);

export interface MyGroup extends Group {
  myRole: GroupRole;
  /** Everyone in the group's display names, oldest member first. */
  memberNames: string[];
}

async function myUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw toApiError(error ?? { message: 'not_signed_in' });
  return data.user.id;
}

/** Groups the signed-in user belongs to, newest first. */
export async function listMyGroups(): Promise<MyGroup[]> {
  const uid = await myUserId();
  const rows = unwrap(
    await supabase
      .from('group_members')
      .select('role, groups(*, group_members(created_at, profiles(display_name)))')
      .eq('user_id', uid)
      .order('created_at', { ascending: false }),
  );
  return rows.flatMap((r) => {
    if (!r.groups) return [];
    const { group_members: members, ...group } = r.groups;
    const memberNames = [...(members ?? [])]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((m) => m.profiles?.display_name ?? 'Unknown');
    return [{ ...group, myRole: r.role as GroupRole, memberNames }];
  });
}

/** Your role in a group, or null if you're not in it. */
export async function getMyGroupRole(groupId: string): Promise<GroupRole | null> {
  const uid = await myUserId();
  const rows = unwrap(await supabase.from('group_members').select('role').eq('group_id', groupId).eq('user_id', uid));
  return (rows[0]?.role as GroupRole | undefined) ?? null;
}

export async function getGroup(groupId: string): Promise<Group> {
  return unwrap(await supabase.from('groups').select('*').eq('id', groupId).single());
}

/** Members with their usernames, owner first, then admins, then members. */
export async function listGroupMembers(groupId: string): Promise<GroupMember[]> {
  const rows = unwrap(
    await supabase
      .from('group_members')
      .select('user_id, role, created_at, profiles(username, display_name, avatar_url)')
      .eq('group_id', groupId)
      .order('created_at'),
  );
  const rank = { owner: 0, admin: 1, member: 2 } as Record<string, number>;
  return rows
    .map((r) => ({
      userId: r.user_id,
      role: r.role as GroupRole,
      joinedAt: r.created_at,
      username: r.profiles?.username ?? 'unknown',
      displayName: r.profiles?.display_name ?? 'Unknown',
      avatarUrl: r.profiles?.avatar_url ?? null,
    }))
    .sort((a, b) => rank[a.role] - rank[b.role]);
}

export async function createGroup(name: string, currency: string): Promise<Group> {
  return unwrap(await supabase.rpc('create_group', { p_name: name, p_currency: currency }));
}

export interface JoinResult {
  groupId: string;
  groupName: string;
  /** 'requested': waiting for an owner or admin to approve; 'member': already in. */
  status: 'requested' | 'member';
}

/** Opening an invite link sends a join request (or says you're already in). */
export async function requestToJoin(token: string): Promise<JoinResult> {
  const rows = unwrap(await supabase.rpc('request_to_join', { p_token: token }));
  const r = rows[0];
  return { groupId: r.group_id, groupName: r.group_name, status: r.status as JoinResult['status'] };
}

export interface JoinRequest {
  userId: string;
  username: string;
  displayName: string;
  requestedAt: string;
}

/** Pending join requests (owners and admins only; others get an empty list). */
export async function listJoinRequests(groupId: string): Promise<JoinRequest[]> {
  const rows = unwrap(
    await supabase
      .from('group_join_requests')
      .select('user_id, created_at, profiles(username, display_name)')
      .eq('group_id', groupId)
      .order('created_at'),
  );
  return rows.map((r) => ({
    userId: r.user_id,
    username: r.profiles?.username ?? '',
    displayName: r.profiles?.display_name ?? '',
    requestedAt: r.created_at,
  }));
}

export async function approveJoinRequest(groupId: string, userId: string): Promise<void> {
  unwrap(await supabase.rpc('approve_join_request', { p_group: groupId, p_user: userId }));
}

export async function declineJoinRequest(groupId: string, userId: string): Promise<void> {
  unwrap(await supabase.rpc('decline_join_request', { p_group: groupId, p_user: userId }));
}

/** Owners and admins add someone by username; they're in straight away. */
export async function addGroupMember(groupId: string, username: string): Promise<void> {
  unwrap(await supabase.rpc('add_group_member', { p_group: groupId, p_username: username }));
}

export async function updateGroupSettings(
  groupId: string,
  settings: { name: string; currency: string; sessionStarters: SessionStarters },
): Promise<Group> {
  return unwrap(
    await supabase.rpc('update_group_settings', {
      p_group: groupId,
      p_name: settings.name,
      p_currency: settings.currency,
      p_session_starters: settings.sessionStarters,
    }),
  );
}

export async function setMemberRole(groupId: string, userId: string, role: 'admin' | 'member'): Promise<void> {
  unwrap(await supabase.rpc('set_member_role', { p_group: groupId, p_user: userId, p_role: role }));
}

export async function resetInviteToken(groupId: string): Promise<string> {
  return unwrap(await supabase.rpc('reset_invite_token', { p_group: groupId }));
}

export async function leaveGroup(groupId: string): Promise<void> {
  unwrap(await supabase.rpc('leave_group', { p_group: groupId }));
}

/** The link friends tap to join. Opens the app at the join screen. */
export function inviteLink(token: string): string {
  return `basementbankrolls://join/${token}`;
}

/**
 * Pulls the invite code out of whatever someone pasted: a full invite link, or just the code.
 * Returns null if there's nothing usable.
 */
export function inviteTokenFrom(text: string): string | null {
  const trimmed = text.trim();
  const match = /join\/([A-Za-z0-9_-]+)/.exec(trimmed);
  if (match) return match[1];
  return /^[A-Za-z0-9_-]+$/.test(trimmed) ? trimmed : null;
}
