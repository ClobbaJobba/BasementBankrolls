import { supabase } from '../lib/supabase';
import { addKnownErrors, unwrap } from './rpc';
import type { SessionPlayer } from './types';

addKnownErrors(['invalid_name', 'guest_in_live_session', 'both_in_session', 'not_member', 'not_found', 'session_ended']);

/** The longest guest name allowed (the database checks this too). */
export const GUEST_NAME_MAX = 40;

/**
 * A player without an account, tracked in one group. When they make an account and join
 * the group, an owner or admin merges the guest into it.
 */
export interface Guest {
  id: string;
  groupId: string;
  groupName: string;
  currency: string;
  displayName: string;
  /** Ended sessions they've played. */
  sessionsPlayed: number;
  /** Their net across those sessions, in cents (the group's currency). Null when a discreet group keeps it from you. */
  resultCents: number | null;
}

/** Every guest in your groups, by name. */
export async function listMyGuests(): Promise<Guest[]> {
  const rows = unwrap(await supabase.rpc('my_guests'));
  return rows.map((r) => ({
    id: r.id,
    groupId: r.group_id,
    groupName: r.group_name,
    currency: r.currency,
    displayName: r.display_name,
    sessionsPlayed: r.sessions_played,
    resultCents: r.result_cents,
  }));
}

/** One finished session a guest played, newest first: the guest page's list. */
export interface GuestSession {
  sessionId: string;
  /** The session's name, else its preset's, else the group's. */
  title: string;
  endedAt: string;
  /** Their result, every game in the session added together. Null when a discreet group keeps it from you. */
  resultCents: number | null;
}

/** A guest's finished sessions, newest first. */
export async function listGuestSessions(guestId: string): Promise<GuestSession[]> {
  const rows = unwrap(await supabase.rpc('guest_sessions', { p_guest: guestId }));
  return rows.map((r) => ({ sessionId: r.session_id, title: r.title, endedAt: r.ended_at, resultCents: r.result_cents }));
}

/** Adds a guest to a group (or returns the guest already there with that name). Returns their id. */
export async function addGuest(groupId: string, name: string): Promise<string> {
  return unwrap(await supabase.rpc('add_guest', { p_group: groupId, p_name: name })).id;
}

/** The host seats a guest in a live session. */
export async function addGuestToSession(sessionId: string, guestId: string): Promise<SessionPlayer> {
  return unwrap(await supabase.rpc('add_guest_to_session', { p_session: sessionId, p_guest: guestId }));
}

/**
 * Which of these guests are seated in a live session right now (cashed-out players don't
 * count), so the host can see who's busy before trying to seat them. A guest can only be
 * live in one session at a time.
 */
export async function listBusyGuestIds(guestIds: string[]): Promise<string[]> {
  if (guestIds.length === 0) return [];
  const rows = unwrap(await supabase.from('session_players').select('guest_id').in('guest_id', guestIds).eq('is_live', true));
  return rows.map((r) => r.guest_id).filter((id): id is string => id !== null);
}

/** Moves a guest's sessions to a group member's account and deletes the guest. Returns how many sessions moved. */
export async function mergeGuest(guestId: string, userId: string): Promise<number> {
  return unwrap(await supabase.rpc('merge_guest', { p_guest: guestId, p_user: userId }));
}

/** Whether a player matches what's typed in the search box (name, or @username for people with accounts). */
export function playerMatches(p: { displayName: string; username?: string }, query: string): boolean {
  const q = query.trim().toLowerCase().replace(/^@/, '');
  return !q || p.displayName.toLowerCase().includes(q) || (p.username ?? '').toLowerCase().includes(q);
}
