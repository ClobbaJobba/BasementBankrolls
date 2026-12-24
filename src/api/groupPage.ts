import { supabase } from '../lib/supabase';
import { addKnownErrors, unwrap } from './rpc';
import type { MemberView } from './types';

addKnownErrors(['not_found', 'already_member', 'code_only', 'invalid_setting', 'invalid_name', 'invalid_dates', 'season_overlaps', 'follow_to_comment']);

/**
 * Who can see a group. 'private' (the default): its members, and the nights a player played on
 * their own profile. 'public': anyone can open its page. 'discreet': nothing shows outside it.
 */
export type GroupVisibility = 'private' | 'public' | 'discreet';

/** The top of a group's page, for a member or (when it's public) anyone. */
export interface GroupPage {
  id: string;
  name: string;
  avatar: string | null;
  description: string | null;
  currency: string;
  visibility: GroupVisibility;
  publicSince: string | null;
  /** What members of a discreet group see of each other's numbers: the owner's setting. */
  memberView: MemberView;
  /** What that leaves you: owners and admins always see everything. */
  myView: MemberView;
  isMember: boolean;
  host: string | null;
  hostId: string | null;
  /** People who follow it without being in it. */
  followers: number;
  players: number;
  /** Finished nights you can see. */
  nights: number;
  following: boolean;
  /** You've asked to join and no one has answered yet. */
  asked: boolean;
  /** Its page takes requests to join (the invite code works either way). */
  canAsk: boolean;
  /** You're a member who hasn't been told yet that it's public. */
  tellPublic: boolean;
  /** False when you keep this group off your profile. */
  onProfile: boolean;
}

/** Throws 'not_found' when the group isn't yours and isn't public. */
export async function getGroupPage(groupId: string): Promise<GroupPage> {
  return unwrap(await supabase.rpc('group_page', { p_group: groupId })) as unknown as GroupPage;
}

interface BoardPlayer {
  /** Tells players apart: their id, or a guest's or deleted account's. */
  who: string;
  userId: string | null;
  name: string;
  username: string | null;
  avatar: string | null;
  nights: number;
}
export interface BoardRow extends BoardPlayer {
  /** Null when you only see your own numbers. */
  place: number | null;
  /** Null when it isn't yours to see. */
  cents: number | null;
  /** Results by game type, empty when they aren't yours to see. */
  results: Record<string, number>;
  /** Places gained since the night before last (below zero: lost). Null for someone new. */
  move: number | null;
}
export interface GroupBoard {
  /** What you see of the others: 'ranks' has places without amounts, 'own' just your own row. */
  view: MemberView;
  /** One private player's result could be worked out from the rest, so only the top places are here. */
  topOnly: boolean;
  nights: number;
  firstNight: string | null;
  players: number;
  rows: BoardRow[];
  /** Players whose stats you can't see. */
  hidden: BoardPlayer[];
}

/** A stretch of time, as ISO times: from (included) to (not included). Null for no limit. */
export interface TimeSpan {
  from: string | null;
  to: string | null;
}

const spanArgs = (s: TimeSpan) => ({ ...(s.from ? { p_from: s.from } : {}), ...(s.to ? { p_to: s.to } : {}) });

export async function getGroupBoard(groupId: string, span: TimeSpan): Promise<GroupBoard> {
  return unwrap(await supabase.rpc('group_board', { p_group: groupId, ...spanArgs(span) })) as unknown as GroupBoard;
}

export interface MomentPlayer {
  userId: string;
  name: string;
  username: string;
  avatar: string | null;
}
interface Moment {
  /** It's from the stretch of time asked for. False for all time, and always for a run. */
  inSpan: boolean;
}
/** Two players who've shared at least three nights, one of them in the last 30 days. */
export interface RivalryMoment extends Moment {
  kind: 'rivalry';
  nights: number;
  lastAt: string;
  /** `wins` is the shared nights they finished ahead. */
  a: MomentPlayer & { wins: number };
  b: MomentPlayer & { wins: number };
  /** Every night they shared, oldest first, with who finished ahead (null for a tie). */
  results: { at: string; winner: string | null }[];
}
/** The biggest climb from a low point: in the red then, above even now. */
export interface ComebackMoment extends Moment {
  kind: 'comeback';
  player: MomentPlayer;
  lowCents: number;
  lowAt: string;
  nowCents: number;
  /** Their place on the leaderboard, or null when that can't be shown. */
  place: number | null;
  /** Nights played since the low point. */
  nightsSince: number;
  /** Where they stood after each night. */
  line: number[];
}
/** The longest run of winning nights still going, three or more. */
export interface HotMoment extends Moment {
  kind: 'hot';
  player: MomentPlayer;
  wins: number;
  wonCents: number;
  /** The night before the run, if there was one, then the run, oldest first. */
  nights: { at: string; cents: number }[];
}
export type GroupMoment = RivalryMoment | ComebackMoment | HotMoment;

/** The moments on a group's Highlights, in order. One nobody qualifies for is left out. */
export async function getGroupMoments(groupId: string, span: TimeSpan): Promise<GroupMoment[]> {
  return unwrap(await supabase.rpc('group_moments', { p_group: groupId, ...spanArgs(span) })) as unknown as GroupMoment[];
}

export interface Season {
  id: string;
  name: string;
  /** Its first and last days, 'YYYY-MM-DD'. */
  startsOn: string;
  endsOn: string;
  /** The same as moments: from startsAt, up to but not including endsAt. */
  startsAt: string;
  endsAt: string;
  nights: number;
  /** Who's in front, or won it. */
  leader: string | null;
}

/** A group's seasons, newest first. */
export async function listSeasons(groupId: string): Promise<Season[]> {
  const rows = unwrap(await supabase.rpc('group_seasons', { p_group: groupId }));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    startsOn: r.starts_on,
    endsOn: r.ends_on,
    startsAt: r.starts_at,
    endsAt: r.ends_at,
    nights: r.nights,
    leader: r.leader,
  }));
}

/** Makes a season, or changes one (`id`). Owners and admins only. */
export async function saveSeason(
  groupId: string,
  season: { id?: string; name: string; startsOn: string; endsOn: string; timeZone: string },
): Promise<void> {
  unwrap(
    await supabase.rpc('save_season', {
      p_group: groupId,
      p_name: season.name,
      p_starts_on: season.startsOn,
      p_ends_on: season.endsOn,
      p_time_zone: season.timeZone,
      ...(season.id ? { p_season: season.id } : {}),
    }),
  );
}

export async function deleteSeason(seasonId: string): Promise<void> {
  unwrap(await supabase.rpc('delete_season', { p_season: seasonId }));
}

/** Follows a public group (its nights join your feed), or stops. */
export async function followGroup(groupId: string, on: boolean): Promise<void> {
  unwrap(await supabase.rpc('follow_group', { p_group: groupId, p_on: on }));
}

/** Asks to join a public group from its page. */
export async function askToJoin(groupId: string): Promise<void> {
  unwrap(await supabase.rpc('ask_to_join', { p_group: groupId }));
}

/** What an invite code shows before you ask to join. */
export type CodeGroup = Pick<GroupPage, 'id' | 'name' | 'avatar' | 'description' | 'visibility' | 'isMember' | 'host' | 'asked'>;

export async function groupFromCode(code: string): Promise<CodeGroup> {
  return unwrap(await supabase.rpc('group_from_code', { p_token: code })) as unknown as CodeGroup;
}

/** The owner only. */
export async function setGroupVisibility(groupId: string, visibility: GroupVisibility): Promise<void> {
  unwrap(await supabase.rpc('set_group_visibility', { p_group: groupId, p_visibility: visibility }));
}

/** What members of a discreet group see of each other's numbers. The owner only. */
export async function setMemberView(groupId: string, view: MemberView): Promise<void> {
  unwrap(await supabase.rpc('set_member_view', { p_group: groupId, p_view: view }));
}

/** Whether a public group's page takes requests to join. Owners and admins only. */
export async function setAskToJoin(groupId: string, on: boolean): Promise<void> {
  unwrap(await supabase.rpc('set_ask_to_join', { p_group: groupId, p_on: on }));
}

/** Whether your nights in a group count on your profile (and your numbers on its public page). */
export async function setGroupOnProfile(groupId: string, on: boolean): Promise<void> {
  unwrap(await supabase.rpc('set_group_on_profile', { p_group: groupId, p_on: on }));
}

/** You've read that the group is public now. */
export async function publicGroupSeen(groupId: string): Promise<void> {
  unwrap(await supabase.rpc('public_group_seen', { p_group: groupId }));
}
