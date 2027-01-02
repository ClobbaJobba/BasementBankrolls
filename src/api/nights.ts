import { supabase } from '../lib/supabase';
import type { Json } from './database.types';
import { addKnownErrors, unwrap } from './rpc';
import type { MoneyMode, Session } from './types';

addKnownErrors(['night_in_past', 'invalid_seats', 'night_closed', 'invalid_answer', 'text_too_long', 'not_found', 'already_in_live_session', 'invalid_settings']);

export type NightAnswer = 'in' | 'maybe' | 'out';

/** A scheduled game, as you see it. */
export interface GameNight {
  id: string;
  groupId: string;
  groupName: string;
  currency: string;
  hostId: string | null;
  hostName: string | null;
  startsAt: string;
  /** A short name everyone sees, like "My place". */
  place: string | null;
  /** Only filled in for the host and people with a seat. */
  address: string | null;
  /** Null means no limit. */
  seats: number | null;
  gameKind: string;
  settings: Json;
  presetId: string | null;
  presetName: string | null;
  moneyMode: MoneyMode;
  note: string | null;
  status: 'scheduled' | 'started' | 'cancelled';
  /** The live session it became. */
  sessionId: string | null;
  /** Everyone who's in, guests and the waitlist included. */
  inCount: number;
  myAnswer: NightAnswer | null;
  /** Your place in line if you're in. Past `seats` is the waitlist. */
  myPlace: number | null;
  /** You can start it or call it off: the host, or the group's owner and admins. */
  canManage: boolean;
}

/** Someone in the group and their answer, or a guest whose seat is being held. */
export interface NightPerson {
  /** Null for a guest. */
  userId: string | null;
  username: string | null;
  displayName: string;
  avatarUrl: string | null;
  /** Null when they haven't answered. */
  answer: NightAnswer | null;
  place: number | null;
  /** In, with a seat (not on the waitlist). */
  seated: boolean;
  /** Set for a guest, with who's bringing them. */
  guestId: string | null;
  heldBy: string | null;
  heldByName: string | null;
}

/** What the Later form saves. */
export interface NightInput {
  startsAt: Date;
  place: string;
  address: string;
  seats: number | null;
  gameKind: string;
  settings: Json;
  presetId: string | null;
  moneyMode: MoneyMode;
  note: string;
}

async function nights(args: { p_group?: string; p_night?: string }): Promise<GameNight[]> {
  const rows = unwrap(await supabase.rpc('my_game_nights', args));
  return rows.map((r) => ({
    id: r.id,
    groupId: r.group_id,
    groupName: r.group_name,
    currency: r.currency,
    hostId: r.host_id,
    hostName: r.host_name,
    startsAt: r.starts_at,
    place: r.place,
    address: r.address,
    seats: r.seats,
    gameKind: r.game_kind,
    settings: r.settings,
    presetId: r.preset_id,
    presetName: r.preset_name,
    moneyMode: r.money_mode as MoneyMode,
    note: r.note,
    status: r.status as GameNight['status'],
    sessionId: r.session_id,
    inCount: r.in_count,
    myAnswer: r.my_answer as NightAnswer | null,
    myPlace: r.my_place,
    canManage: r.can_manage,
  }));
}

/** The nights coming up, soonest first: in all your groups, or just one. */
export function listGameNights(groupId?: string): Promise<GameNight[]> {
  return nights(groupId ? { p_group: groupId } : {});
}

/** One night, whether it's coming up, started or called off. Null if it isn't in a group of yours. */
export async function getGameNight(nightId: string): Promise<GameNight | null> {
  return (await nights({ p_night: nightId }))[0] ?? null;
}

/** Everyone in the group with their answer, and the guests coming: seats, waitlist, maybe, no answer, out. */
export async function listNightPeople(nightId: string): Promise<NightPerson[]> {
  const rows = unwrap(await supabase.rpc('game_night_people', { p_night: nightId }));
  return rows.map((r) => ({
    userId: r.user_id,
    username: r.username,
    displayName: r.display_name,
    avatarUrl: r.avatar_url,
    answer: r.answer as NightAnswer | null,
    place: r.place,
    seated: r.seated,
    guestId: r.guest_id,
    heldBy: r.held_by,
    heldByName: r.held_by_name,
  }));
}

function nightArgs(n: NightInput) {
  return {
    p_starts_at: n.startsAt.toISOString(),
    p_place: n.place,
    p_address: n.address,
    p_game_kind: n.gameKind,
    p_settings: n.settings,
    p_money_mode: n.moneyMode,
    p_note: n.note,
    ...(n.seats !== null ? { p_seats: n.seats } : {}),
    ...(n.presetId ? { p_preset: n.presetId } : {}),
  };
}

/** Schedules a game. You host it, and you're in. Returns the night's id. */
export async function scheduleGame(groupId: string, night: NightInput): Promise<string> {
  return unwrap(await supabase.rpc('schedule_game', { p_group: groupId, ...nightArgs(night) })).id;
}

/** Changes a night you host. Everyone keeps their answer. */
export async function updateGameNight(nightId: string, night: NightInput): Promise<void> {
  unwrap(await supabase.rpc('update_game_night', { p_night: nightId, ...nightArgs(night) }));
}

export async function cancelGameNight(nightId: string): Promise<void> {
  unwrap(await supabase.rpc('cancel_game_night', { p_night: nightId }));
}

export async function answerGameNight(nightId: string, answer: NightAnswer): Promise<void> {
  unwrap(await supabase.rpc('answer_game_night', { p_night: nightId, p_answer: answer }));
}

/** Holds a seat for one of the group's guests. You have to be in, or run the night. Full means they wait in line. */
export async function holdNightSeat(nightId: string, guestId: string): Promise<void> {
  unwrap(await supabase.rpc('hold_night_seat', { p_night: nightId, p_guest: guestId }));
}

/** Lets a guest's seat go: whoever is bringing them, or whoever runs the night. */
export async function releaseNightSeat(nightId: string, guestId: string): Promise<void> {
  unwrap(await supabase.rpc('release_night_seat', { p_night: nightId, p_guest: guestId }));
}

/** Turns the night into a live session with its setup and everyone who has a seat, guests too. */
export async function startGameNight(nightId: string): Promise<Session> {
  return unwrap(await supabase.rpc('start_game_night', { p_night: nightId }));
}
