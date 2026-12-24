import { supabase } from '../lib/supabase';
import type { DateWindow } from '../lib/time';
import { addKnownErrors, unwrap } from './rpc';

/** One row per player per game type, straight from the database. */
export interface LeaderboardDbRow {
  user_id: string | null;
  display_name: string;
  sessions_played: number;
  game_kind: string;
  /** Null when a discreet group keeps it from you. */
  result_cents: number | null;
}

export async function getGroupLeaderboard(groupId: string, window: DateWindow): Promise<LeaderboardDbRow[]> {
  return unwrap(
    await supabase.rpc('group_leaderboard', {
      p_group: groupId,
      ...(window.from ? { p_from: window.from.toISOString() } : {}),
      ...(window.to ? { p_to: window.to.toISOString() } : {}),
    }),
  );
}

export interface MyTotalsDbRow {
  group_id: string;
  group_name: string;
  currency: string;
  game_kind: string;
  result_cents: number;
  /** True for results from your personal logs (outside groups). */
  is_personal: boolean;
}

/** Which results the Bankroll shows: everything, only groups, or only personal logs. */
export type BankrollSource = 'all' | 'groups' | 'personal';

export function filterBySource(rows: MyTotalsDbRow[], source: BankrollSource): MyTotalsDbRow[] {
  if (source === 'all') return rows;
  return rows.filter((r) => r.is_personal === (source === 'personal'));
}

/** The signed-in user's results per group and game type. */
/** Your results per group and game. Limit to sessions that ended in [from, to) with ISO times. */
export async function getMyTotals(range: { from?: string; to?: string } = {}): Promise<MyTotalsDbRow[]> {
  return unwrap(
    await supabase.rpc('my_totals', {
      ...(range.from ? { p_from: range.from } : {}),
      ...(range.to ? { p_to: range.to } : {}),
    }),
  );
}

addKnownErrors(['too_many_people', 'not_friends', 'not_member', 'invalid_user']);

/** One person's result for one finished session, for the bankroll graph. */
export interface BankrollPointRow {
  /** Who the row belongs to; for a deleted account, 'deleted:<name>' (group graphs only). */
  person_key?: string;
  user_id: string | null;
  display_name: string;
  is_me: boolean;
  session_id: string;
  ended_at: string;
  group_id: string;
  group_name: string;
  currency: string;
  is_personal: boolean;
  result_cents: number;
}

/**
 * Your finished sessions in [from, to), plus those of up to 10 friends, oldest first.
 * The database refuses anyone who isn't your friend.
 */
export async function getBankrollSeries(
  friendIds: string[],
  range: { from?: string; to?: string } = {},
  gameKind?: string | null,
): Promise<BankrollPointRow[]> {
  return unwrap(
    await supabase.rpc('bankroll_series', {
      p_friends: friendIds,
      ...(gameKind ? { p_game_kind: gameKind } : {}),
      ...(range.from ? { p_from: range.from } : {}),
      ...(range.to ? { p_to: range.to } : {}),
    }),
  );
}

/** Everyone's finished sessions in one of your groups, in [from, to), oldest first. */
export async function getGroupBankrollSeries(
  groupId: string,
  range: { from?: string; to?: string } = {},
  gameKind?: string | null,
): Promise<BankrollPointRow[]> {
  return unwrap(
    await supabase.rpc('group_bankroll_series', {
      p_group: groupId,
      ...(gameKind ? { p_game_kind: gameKind } : {}),
      ...(range.from ? { p_from: range.from } : {}),
      ...(range.to ? { p_to: range.to } : {}),
    }),
  );
}

/** One of your results: a finished session and game type, with what you put in. */
export interface MyResultRow {
  session_id: string;
  group_id: string;
  group_name: string;
  is_personal: boolean;
  currency: string;
  game_kind: string;
  started_at: string;
  ended_at: string;
  result_cents: number;
  /** What you put in: poker buy-ins, a flip's price. */
  stake_cents: number;
  /** Times you bought in again after your first (poker). Games without rebuys: 0. */
  rebuys: number;
}

/** Your results for sessions that ended in [from, to), oldest first. No range: all time. */
export async function getMyResults(range: { from?: string; to?: string } = {}): Promise<MyResultRow[]> {
  return unwrap(
    await supabase.rpc('my_results', {
      ...(range.from ? { p_from: range.from } : {}),
      ...(range.to ? { p_to: range.to } : {}),
    }),
  );
}

/** Someone you've played with: only the sessions you both played, in one currency. */
export interface RivalRow {
  user_id: string;
  display_name: string;
  username: string;
  avatar_url: string | null;
  currency: string;
  sessions: number;
  /** Sessions you finished ahead of them, behind them, and level to the cent. */
  wins: number;
  losses: number;
  ties: number;
  my_net_cents: number;
  their_net_cents: number;
  /** How far ahead of them you finished on your best night; null if you never beat them. */
  best_margin_cents: number | null;
  /** How far behind on your worst night (negative); null if they never beat you. */
  worst_margin_cents: number | null;
  last_played_at: string;
  /** A guest (no account): user_id is then the guest's id, and there's no username or picture. */
  guest?: boolean;
}

/**
 * Everyone you've played with in [from, to), most played first. Only groups you're still in;
 * blocked and deleted accounts are left out.
 */
export async function getRivals(range: { from?: string; to?: string } = {}, gameKind?: string | null): Promise<RivalRow[]> {
  return unwrap(
    await supabase.rpc('rivals', {
      ...(gameKind ? { p_game_kind: gameKind } : {}),
      ...(range.from ? { p_from: range.from } : {}),
      ...(range.to ? { p_to: range.to } : {}),
    }),
  );
}

/** Every guest (no account) you've played with in [from, to), shaped like a rival with `guest` set. */
export async function getGuestRivals(range: { from?: string; to?: string } = {}, gameKind?: string | null): Promise<RivalRow[]> {
  const rows = unwrap(
    await supabase.rpc('guest_rivals', {
      ...(gameKind ? { p_game_kind: gameKind } : {}),
      ...(range.from ? { p_from: range.from } : {}),
      ...(range.to ? { p_to: range.to } : {}),
    }),
  );
  return rows.map(({ guest_id, ...r }) => ({ ...r, user_id: guest_id, username: '', avatar_url: null, guest: true }));
}

/** One session you and a rival both played, with both results. */
export interface RivalrySessionRow {
  session_id: string;
  /** The session's name, else its preset's, else the group's. */
  title: string;
  started_at: string;
  ended_at: string;
  group_id: string;
  group_name: string;
  currency: string;
  my_result_cents: number;
  their_result_cents: number;
}

/** Every session you and one person both played in [from, to), oldest first. */
export async function getRivalrySessions(
  otherId: string,
  range: { from?: string; to?: string } = {},
  gameKind?: string | null,
): Promise<RivalrySessionRow[]> {
  return unwrap(
    await supabase.rpc('rivalry_sessions', {
      p_other: otherId,
      ...(gameKind ? { p_game_kind: gameKind } : {}),
      ...(range.from ? { p_from: range.from } : {}),
      ...(range.to ? { p_to: range.to } : {}),
    }),
  );
}

/** Every session you and one guest both played in [from, to), oldest first. */
export async function getGuestRivalrySessions(
  guestId: string,
  range: { from?: string; to?: string } = {},
  gameKind?: string | null,
): Promise<RivalrySessionRow[]> {
  return unwrap(
    await supabase.rpc('guest_rivalry_sessions', {
      p_guest: guestId,
      ...(gameKind ? { p_game_kind: gameKind } : {}),
      ...(range.from ? { p_from: range.from } : {}),
      ...(range.to ? { p_to: range.to } : {}),
    }),
  );
}
