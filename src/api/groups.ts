import { supabase } from "../lib/supabase";
import { addKnownErrors, toApiError, unwrap } from "./rpc";
import type { Group, GroupMember, GroupRole, SessionStarters } from "./types";

addKnownErrors([
  "invalid_group_name",
  "invalid_currency",
  "invalid_invite",
  "invalid_setting",
  "not_a_member",
  "no_request",
  "invalid_user",
  "invalid_description",
  "invalid_tiers",
  "rules_too_long",
  "member_in_live_session",
]);

export interface MyGroup extends Group {
  myRole: GroupRole;
  /** Everyone in the group's display names, oldest member first. */
  memberNames: string[];
  /** True while a session is being played in the group. */
  hasLiveSession: boolean;
}

async function myUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user)
    throw toApiError(error ?? { message: "not_signed_in" });
  return data.user.id;
}

/** Groups the signed-in user belongs to, newest first. */
export async function listMyGroups(): Promise<MyGroup[]> {
  const uid = await myUserId();
  const rows = unwrap(
    await supabase
      .from("group_members")
      .select(
        "role, groups(*, group_members(created_at, profiles(display_name)), sessions(status))",
      )
      .eq("user_id", uid)
      .order("created_at", { ascending: false }),
  );
  return rows.flatMap((r) => {
    // Your hidden personal group (for personal logs) isn't a real group.
    if (!r.groups || r.groups.is_personal) return [];
    const { group_members: members, sessions, ...group } = r.groups;
    const memberNames = [...(members ?? [])]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map((m) => m.profiles?.display_name ?? "Unknown");
    const hasLiveSession = (sessions ?? []).some((x) => x.status === "live");
    return [
      { ...group, myRole: r.role as GroupRole, memberNames, hasLiveSession },
    ];
  });
}

/** Your role in a group, or null if you're not in it. */
export async function getMyGroupRole(
  groupId: string,
): Promise<GroupRole | null> {
  const uid = await myUserId();
  const rows = unwrap(
    await supabase
      .from("group_members")
      .select("role")
      .eq("group_id", groupId)
      .eq("user_id", uid),
  );
  return (rows[0]?.role as GroupRole | undefined) ?? null;
}

export async function getGroup(groupId: string): Promise<Group> {
  return unwrap(
    await supabase.from("groups").select("*").eq("id", groupId).single(),
  );
}

/** Members with their usernames, owner first, then admins, then members. */
export async function listGroupMembers(
  groupId: string,
): Promise<GroupMember[]> {
  const rows = unwrap(
    await supabase
      .from("group_members")
      .select(
        "user_id, role, created_at, profiles(username, display_name, avatar_url)",
      )
      .eq("group_id", groupId)
      .order("created_at"),
  );
  const rank = { owner: 0, admin: 1, member: 2 } as Record<string, number>;
  return rows
    .map((r) => ({
      userId: r.user_id,
      role: r.role as GroupRole,
      joinedAt: r.created_at,
      username: r.profiles?.username ?? "unknown",
      displayName: r.profiles?.display_name ?? "Unknown",
      avatarUrl: r.profiles?.avatar_url ?? null,
    }))
    .sort((a, b) => rank[a.role] - rank[b.role]);
}

export async function createGroup(
  name: string,
  currency: string,
): Promise<Group> {
  return unwrap(
    await supabase.rpc("create_group", { p_name: name, p_currency: currency }),
  );
}

export interface JoinResult {
  groupId: string;
  groupName: string;
  /** 'requested': waiting for an owner or admin to approve; 'member': already in. */
  status: "requested" | "member";
  /** The group's own rules, to read while you wait. */
  houseRules: string | null;
  bankDifferenceNote: string | null;
}

/** Entering an invite code sends a join request (or says you're already in). */
export async function requestToJoin(token: string): Promise<JoinResult> {
  const rows = unwrap(
    await supabase.rpc("request_to_join", { p_token: token }),
  );
  const r = rows[0];
  return {
    groupId: r.group_id,
    groupName: r.group_name,
    status: r.status as JoinResult["status"],
    houseRules: r.house_rules ?? null,
    bankDifferenceNote: r.bank_difference_note ?? null,
  };
}

export interface JoinRequest {
  userId: string;
  username: string;
  displayName: string;
  requestedAt: string;
}

/** Pending join requests (owners and admins only; others get an empty list). */
export async function listJoinRequests(
  groupId: string,
): Promise<JoinRequest[]> {
  const rows = unwrap(
    await supabase
      .from("group_join_requests")
      .select("user_id, created_at, profiles(username, display_name)")
      .eq("group_id", groupId)
      .order("created_at"),
  );
  return rows.map((r) => ({
    userId: r.user_id,
    username: r.profiles?.username ?? "",
    displayName: r.profiles?.display_name ?? "",
    requestedAt: r.created_at,
  }));
}

/** A request to join one of the groups you run, with that group's name. */
export interface MyJoinRequest extends JoinRequest {
  groupId: string;
  groupName: string;
}

/** Everyone waiting to join a group you own or admin, oldest first. */
export async function listMyJoinRequests(): Promise<MyJoinRequest[]> {
  const managed = (await listMyGroups()).filter(
    (g) => g.myRole === "owner" || g.myRole === "admin",
  );
  const perGroup = await Promise.all(
    managed.map(async (g) =>
      (await listJoinRequests(g.id)).map((r) => ({
        ...r,
        groupId: g.id,
        groupName: g.name,
      })),
    ),
  );
  return perGroup
    .flat()
    .sort((a, b) => a.requestedAt.localeCompare(b.requestedAt));
}

export async function approveJoinRequest(
  groupId: string,
  userId: string,
): Promise<void> {
  unwrap(
    await supabase.rpc("approve_join_request", {
      p_group: groupId,
      p_user: userId,
    }),
  );
}

export async function declineJoinRequest(
  groupId: string,
  userId: string,
): Promise<void> {
  unwrap(
    await supabase.rpc("decline_join_request", {
      p_group: groupId,
      p_user: userId,
    }),
  );
}

/** Owners and admins add someone by username; they're in straight away. */
export async function addGroupMember(
  groupId: string,
  username: string,
): Promise<void> {
  unwrap(
    await supabase.rpc("add_group_member", {
      p_group: groupId,
      p_username: username,
    }),
  );
}

export async function updateGroupSettings(
  groupId: string,
  settings: {
    name: string;
    currency: string;
    sessionStarters: SessionStarters;
    /** Who can add group presets and chip stacks. Left out, it stays as it is. */
    presetEditors?: SessionStarters;
  },
): Promise<Group> {
  return unwrap(
    await supabase.rpc("update_group_settings", {
      p_group: groupId,
      p_name: settings.name,
      p_currency: settings.currency,
      p_session_starters: settings.sessionStarters,
      ...(settings.presetEditors ? { p_preset_editors: settings.presetEditors } : {}),
    }),
  );
}

/** Sets a group's description; blank text clears it. Owners and admins only. */
export async function setGroupDescription(
  groupId: string,
  description: string,
): Promise<void> {
  unwrap(
    await supabase.rpc("set_group_description", {
      p_group: groupId,
      p_description: description,
    }),
  );
}

/** Longest house rules and bank differences note a group can save (the database checks the same). */
export const MAX_HOUSE_RULES = 2000;
export const MAX_BANK_NOTE = 500;

/** Sets the house rules and what happens when the bank doesn't match, both part of the group's bio. Blank clears one. Owners and admins only. */
export async function setGroupRules(
  groupId: string,
  rules: { houseRules: string; bankDifferenceNote: string },
): Promise<void> {
  unwrap(
    await supabase.rpc("set_group_rules", {
      p_group: groupId,
      p_house_rules: rules.houseRules,
      p_bank_difference_note: rules.bankDifferenceNote,
    }),
  );
}

/**
 * Takes someone out of a group; their results stay in its history. With `ban`, the invite
 * code stops working for them. The owner can remove anyone, admins only members.
 */
export async function removeGroupMember(
  groupId: string,
  userId: string,
  ban: boolean,
): Promise<void> {
  unwrap(
    await supabase.rpc("remove_group_member", {
      p_group: groupId,
      p_user: userId,
      p_ban: ban,
    }),
  );
}

/** Someone a group won't let back in. */
export interface GroupBan {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

/** Who can't rejoin, newest first. Owners and admins only. */
export async function listGroupBans(groupId: string): Promise<GroupBan[]> {
  const rows = unwrap(
    await supabase.rpc("list_group_bans", { p_group: groupId }),
  );
  return rows.map((r) => ({
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
  }));
}

/** Lets someone ask to join again. It doesn't add them back. */
export async function liftGroupBan(
  groupId: string,
  userId: string,
): Promise<void> {
  unwrap(
    await supabase.rpc("lift_group_ban", { p_group: groupId, p_user: userId }),
  );
}

/** Sets a group's five leaderboard tier names and emoji, best first; null goes back to the defaults. Owners and admins only. */
export async function setGroupTiers(
  groupId: string,
  tiers: { name: string; badge: string }[] | null,
): Promise<void> {
  unwrap(
    await supabase.rpc("set_group_tiers", {
      p_group: groupId,
      p_tiers: tiers,
    }),
  );
}

export async function setMemberRole(
  groupId: string,
  userId: string,
  role: "admin" | "member",
): Promise<void> {
  unwrap(
    await supabase.rpc("set_member_role", {
      p_group: groupId,
      p_user: userId,
      p_role: role,
    }),
  );
}

export async function resetInviteToken(groupId: string): Promise<string> {
  return unwrap(await supabase.rpc("reset_invite_token", { p_group: groupId }));
}

export async function leaveGroup(groupId: string): Promise<void> {
  unwrap(await supabase.rpc("leave_group", { p_group: groupId }));
}

/** Invite codes are 6 characters; letters and numbers that are hard to mix up. */
export const INVITE_CODE_LENGTH = 6;

/**
 * Tidies a typed invite code: upper case, without spaces or dashes ("k7q-m3p" is K7QM3P).
 * Returns null if it can't be a code.
 */
export function cleanInviteCode(text: string): string | null {
  const code = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return code.length === INVITE_CODE_LENGTH ? code : null;
}
