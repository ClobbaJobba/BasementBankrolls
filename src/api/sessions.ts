import { allGames, getGame } from '../games/registry';
import { supabase } from '../lib/supabase';
import { addKnownErrors, unwrap } from './rpc';
import type { Json } from './database.types';
import type { Session, SessionPlayer } from './types';

addKnownErrors(['already_in_live_session', 'session_ended', 'unknown_game']);

/** Starts a session. With a preset, the game type and settings come from the preset. */
export async function startSession(
  groupId: string,
  opts: { presetId?: string; gameKind?: string; settings?: Json } = {},
): Promise<Session> {
  return unwrap(
    await supabase.rpc('start_session', {
      p_group: groupId,
      p_game_kind: opts.gameKind ?? 'poker_cash',
      p_settings: opts.settings ?? {},
      ...(opts.presetId ? { p_preset: opts.presetId } : {}),
    }),
  );
}

export async function joinSession(sessionId: string): Promise<SessionPlayer> {
  return unwrap(await supabase.rpc('join_session', { p_session: sessionId }));
}

export interface LiveSessionInfo {
  sessionId: string;
  groupId: string;
  groupName: string;
  startedAt: string;
}

/** The session the signed-in user is playing in right now, if any. */
export async function getMyLiveSession(): Promise<LiveSessionInfo | null> {
  const rows = unwrap(await supabase.rpc('my_live_session'));
  const r = rows[0];
  return r ? { sessionId: r.session_id, groupId: r.group_id, groupName: r.group_name, startedAt: r.started_at } : null;
}

/** A group's sessions, newest first. */
export async function listGroupSessions(groupId: string, limit = 30): Promise<Session[]> {
  return unwrap(
    await supabase.from('sessions').select('*').eq('group_id', groupId).order('started_at', { ascending: false }).limit(limit),
  );
}

export interface SessionData {
  session: Session;
  players: SessionPlayer[];
  currency: string;
  gameData: Record<string, unknown>;
}

/** The game types a session uses: its main game plus every side game. */
export function gamesForSession(session: Pick<Session, 'game_kind'>) {
  return [getGame(session.game_kind), ...allGames().filter((g) => g.isSideGame)];
}

/** Everything the session screen needs, including each game's own data. */
export async function loadSession(sessionId: string): Promise<SessionData> {
  const [session, players] = await Promise.all([
    unwrap(await supabase.from('sessions').select('*, groups(currency)').eq('id', sessionId).single()),
    unwrap(await supabase.from('session_players').select('*').eq('session_id', sessionId).order('created_at')),
  ]);
  const { groups, ...plain } = session as Session & { groups: { currency: string } | null };
  const games = gamesForSession(plain);
  const loaded = await Promise.all(games.map(async (g) => [g.key, g.load ? await g.load(sessionId) : null] as const));
  return { session: plain, players, currency: groups?.currency ?? 'USD', gameData: Object.fromEntries(loaded) };
}
