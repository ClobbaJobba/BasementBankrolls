import { allGames, getGame, liveGames } from '../games/registry';
import { supabase } from '../lib/supabase';
import { addKnownErrors, unwrap } from './rpc';
import type { Json } from './database.types';
import type { Cohost, MemberView, MoneyMode, Session, SessionPlayer, SessionResult } from './types';

addKnownErrors(['already_in_live_session', 'session_ended', 'unknown_game', 'players_not_cashed_out', 'buy_ins_not_approved', 'cash_outs_not_approved', 'ledger_mismatch', 'invalid_new_owner', 'text_too_long', 'session_live', 'invalid_money_mode', 'seat_in_use', 'no_players', 'invalid_user', 'bank_changing']);

/**
 * Starts a session. With a preset, the game type and settings come from the preset.
 * moneyMode left out means the preset's, else a bank game. `playing: false` starts it with
 * no seat for you: you host without playing, and can still take a seat later. `bankUserId` is
 * who in the group holds the bank; left out, it's you.
 */
export async function startSession(
  groupId: string,
  opts: { presetId?: string; gameKind?: string; settings?: Json; moneyMode?: MoneyMode; playing?: boolean; bankUserId?: string } = {},
): Promise<Session> {
  return unwrap(
    await supabase.rpc('start_session', {
      p_group: groupId,
      p_game_kind: opts.gameKind ?? 'poker_cash',
      p_settings: opts.settings ?? {},
      ...(opts.presetId ? { p_preset: opts.presetId } : {}),
      ...(opts.moneyMode ? { p_money_mode: opts.moneyMode } : {}),
      ...(opts.playing === false ? { p_playing: false } : {}),
      ...(opts.bankUserId ? { p_bank: opts.bankUserId } : {}),
    }),
  );
}

/**
 * Ends a session (owner only) and saves everyone's results. Can fail with
 * players_not_cashed_out or cash_outs_not_approved (detail: their names) or ledger_mismatch (detail: cash-outs
 * minus buy-ins, in cents); pass confirmMismatch to end anyway, which writes the difference
 * into the session's history and changes nobody's result.
 */
export async function endSession(sessionId: string, confirmMismatch = false): Promise<Session> {
  return unwrap(await supabase.rpc('end_session', { p_session: sessionId, ...(confirmMismatch ? { p_confirm_mismatch: true } : {}) }));
}

/** Makes someone in the group a co-host of a live session, or stops them being one (host only). */
export async function setCohost(sessionId: string, userId: string, on: boolean): Promise<void> {
  unwrap(await supabase.rpc('set_cohost', { p_session: sessionId, p_user: userId, p_on: on }));
}

/**
 * Deletes a session and everything in it. Only the person who made it, or the group owner.
 * Returns the paths of its photo files so they can be removed too.
 */
export async function deleteSession(sessionId: string): Promise<string[]> {
  return unwrap(await supabase.rpc('delete_session', { p_session: sessionId })) ?? [];
}

/**
 * Hands a live session to a co-host or another player who's still playing (e.g. the owner
 * cashed out early). The session owner or a group owner/admin can do this.
 */
export async function transferSessionOwner(sessionId: string, newOwnerUserId: string): Promise<Session> {
  return unwrap(await supabase.rpc('transfer_session_owner', { p_session: sessionId, p_new_owner: newOwnerUserId }));
}

export async function joinSession(sessionId: string): Promise<SessionPlayer> {
  return unwrap(await supabase.rpc('join_session', { p_session: sessionId }));
}

/** Takes an empty seat (no buy-ins, no cash-out) out of a live session: your own, or anyone's if you're the host. */
export async function removeSeat(playerId: string): Promise<void> {
  unwrap(await supabase.rpc('remove_seat', { p_player: playerId }));
}

export interface LiveSessionInfo {
  sessionId: string;
  groupId: string;
  groupName: string;
  startedAt: string;
}

/** The session the signed-in user is playing in right now, else one they're running without a seat, if any. */
export async function getMyLiveSession(): Promise<LiveSessionInfo | null> {
  const rows = unwrap(await supabase.rpc('my_live_session'));
  const r = rows[0];
  return r ? { sessionId: r.session_id, groupId: r.group_id, groupName: r.group_name, startedAt: r.started_at } : null;
}

/** A session in a group's list, with the name of whoever ran it (null if they deleted their account). */
export type GroupSession = Session & { hostName: string | null; presetName: string | null };

/** A group's sessions, newest first. */
export async function listGroupSessions(groupId: string, limit = 30): Promise<GroupSession[]> {
  const rows = unwrap(
    await supabase
      .from('sessions')
      .select('*, host:profiles!sessions_owner_id_fkey(display_name), preset:game_presets(name)')
      .eq('group_id', groupId)
      .order('started_at', { ascending: false })
      .limit(limit),
  );
  return rows.map(({ host, preset, ...session }) => ({
    ...session,
    hostName: host?.display_name ?? null,
    presetName: preset?.name ?? null,
  }));
}

/** Which of these sessions you ran live. Logged games (flips) have no host, so they're left out. */
export async function sessionsIHosted(userId: string, sessionIds: string[]): Promise<string[]> {
  if (sessionIds.length === 0) return [];
  const rows = unwrap(
    await supabase
      .from('sessions')
      .select('id')
      .in('id', sessionIds)
      .eq('owner_id', userId)
      .in('game_kind', liveGames().map((g) => g.key)),
  );
  return rows.map((r) => r.id);
}

/** What the group's most recent session was played with, for "Same as last time". */
export interface LastSetup {
  gameKind: string;
  settings: Json;
  moneyMode: MoneyMode;
  presetName: string | null;
  /** The preset to start with again, if it's one you can use (the group's, or your own). */
  presetId: string | null;
}

/** The setup of the group's newest session in a game that's played live, or null if there hasn't been one. */
export async function getLastSetup(groupId: string): Promise<LastSetup | null> {
  const [rows, auth] = await Promise.all([
    supabase
      .from('sessions')
      .select('game_kind, settings, money_mode, preset_id, preset:game_presets(name, owner_id, group_id)')
      .eq('group_id', groupId)
      .in('game_kind', liveGames().map((g) => g.key))
      .order('started_at', { ascending: false })
      .limit(1)
      .then(unwrap),
    supabase.auth.getUser(),
  ]);
  const last = rows[0];
  if (!last) return null;
  // Without anything a host has to choose afresh each time, wherever this is used.
  const next = getGame(last.game_kind).settingsForNext;
  const usable = !!last.preset && (last.preset.group_id === groupId || last.preset.owner_id === auth.data.user?.id);
  return {
    gameKind: last.game_kind,
    settings: (next ? next(last.settings) : last.settings) as Json,
    moneyMode: last.money_mode as MoneyMode,
    presetName: last.preset?.name ?? null,
    presetId: usable ? last.preset_id : null,
  };
}

export interface SessionData {
  session: Session;
  players: SessionPlayer[];
  currency: string;
  /** What to call the session if the host hasn't named it: its preset's name, else the group's. */
  fallbackName: string;
  gameData: Record<string, unknown>;
  /** Saved results, once the session has ended (empty while live). */
  results: SessionResult[];
  /** True for a personal log (a session in your hidden personal group). */
  isPersonal: boolean;
  /** The group's name, for the recap card. */
  groupName: string | null;
  /** Who runs it, whether or not they're playing. Null if their account is gone. */
  hostName: string | null;
  /** Who holds the bank: the host unless they picked someone else. Null when settling up after. */
  bankName: string | null;
  cohosts: Cohost[];
  /** What the group does when the bank is off (from its house rules), or null if it hasn't said. */
  bankDifferenceNote: string | null;
  /** What you see of the others' numbers. Less than 'full' leaves them blank in `players` and `gameData`. */
  numbers: MemberView;
  /** Where everyone finished, by session_players id, when that shows and the amounts don't. */
  places: Record<string, number>;
}

/** The game types a session uses: its main game plus every side game. */
export function gamesForSession(session: Pick<Session, 'game_kind'>) {
  return [getGame(session.game_kind), ...allGames().filter((g) => g.isSideGame)];
}

/** Everything the session screen needs, including each game's own data. */
export async function loadSession(sessionId: string): Promise<SessionData> {
  const [session, seats, cohosts] = await Promise.all([
    supabase
      .from('sessions')
      .select('*, groups(currency, name, is_personal, bank_difference_note, visibility), game_presets(name), host:profiles!sessions_owner_id_fkey(display_name), bank:profiles!sessions_bank_id_fkey(display_name)')
      .eq('id', sessionId)
      .single()
      .then(unwrap),
    supabase
      .from('session_players')
      .select('*, approver:profiles!session_players_cash_out_approved_by_fkey(display_name)')
      .eq('session_id', sessionId)
      .order('created_at')
      .then(unwrap),
    supabase
      .from('session_cohosts')
      .select('user_id, profile:profiles!session_cohosts_user_id_fkey(display_name)')
      .eq('session_id', sessionId)
      .order('created_at')
      .then(unwrap),
  ]);
  const { groups, game_presets: preset, host, bank, ...plain } = session;
  // Only a discreet group can keep the other players' numbers from you. Their seats aren't
  // readable then, so who's at the table comes from session_seats.
  const table =
    groups?.visibility === 'discreet'
      ? (unwrap(await supabase.rpc('session_seats', { p_session: sessionId })) as unknown as { view: MemberView; seats: (SessionPlayer & { place: number | null })[] })
      : null;
  const numbers = table?.view ?? 'full';
  const players: SessionPlayer[] = table && numbers !== 'full' ? table.seats : seats;
  const places = numbers === 'ranks' && table ? Object.fromEntries(table.seats.flatMap((p) => (p.place === null ? [] : [[p.id, p.place]]))) : {};
  const games = gamesForSession(plain);
  const [loaded, results] = await Promise.all([
    Promise.all(games.map(async (g) => [g.key, g.load ? await g.load(sessionId) : null] as const)),
    plain.status === 'ended'
      ? unwrap(await supabase.from('session_results').select('*').eq('session_id', sessionId))
      : Promise.resolve([] as SessionResult[]),
  ]);
  return {
    session: plain,
    players,
    currency: groups?.currency ?? 'USD',
    fallbackName: preset?.name ?? groups?.name ?? 'Session',
    gameData: Object.fromEntries(loaded),
    results,
    isPersonal: groups?.is_personal ?? false,
    groupName: groups?.name ?? null,
    hostName: host?.display_name ?? null,
    bankName: plain.money_mode === 'bank' ? ((bank ?? host)?.display_name ?? null) : null,
    cohosts: cohosts.map((c) => ({ userId: c.user_id, name: c.profile?.display_name ?? 'Unknown' })),
    bankDifferenceNote: groups?.bank_difference_note ?? null,
    numbers,
    places,
  };
}

/** Renames a session (host only). A blank name goes back to the automatic one. */
export async function renameSession(sessionId: string, name: string): Promise<Session> {
  return unwrap(await supabase.rpc('rename_session', { p_session: sessionId, p_name: name }));
}

/** Your own log for a session you played. */
/** Names your own post for this session (blank goes back to the session's name). */
export async function setMyPostTitle(sessionId: string, title: string): Promise<void> {
  unwrap(await supabase.rpc('set_my_post_title', { p_session: sessionId, p_title: title }));
}

export async function setMyLog(sessionId: string, text: string): Promise<void> {
  unwrap(await supabase.rpc('set_my_log', { p_session: sessionId, p_text: text }));
}
