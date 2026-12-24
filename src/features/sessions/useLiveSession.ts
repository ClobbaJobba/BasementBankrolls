import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { gamesForSession, loadSession, type SessionData } from '../../api/sessions';
import { supabase } from '../../lib/supabase';
import { formatElapsed } from '../../lib/time';

const TICK_MS = 30_000;

// supabase.channel(name) hands back the existing channel when one with that name is already open,
// and an open channel can't take new listeners. Two screens for the same session (the table and
// the cash-out screen stacked on top of it) would otherwise share one name and crash, so every
// listener gets its own channel name.
let channelCount = 0;
export function liveChannelName(sessionId: string): string {
  channelCount += 1;
  return `session:${sessionId}:${channelCount}`;
}

export interface LiveSession {
  data: SessionData | null;
  error: Error | null;
  /** How long the session has been running (h:mm), counted from the server's start time. */
  elapsed: string;
  refresh(): Promise<void>;
}

/**
 * Loads a session and keeps it up to date: listens for live database changes from other
 * phones, reloads when the app comes back to the foreground, and ticks the timer.
 */
export function useLiveSession(sessionId: string, now: () => Date = () => new Date()): LiveSession {
  const [data, setData] = useState<SessionData | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [clock, setClock] = useState(() => now());
  const nowRef = useRef(now);

  const refresh = useCallback(
    () =>
      loadSession(sessionId).then(
        (next) => {
          setData(next);
          setError(null);
          setClock(nowRef.current());
        },
        (e: unknown) => setError(e instanceof Error ? e : new Error(String(e))),
      ),
    [sessionId],
  );

  // First load, and reload whenever the app returns to the screen (phone unlocked, etc.).
  useEffect(() => {
    loadSession(sessionId).then(
      (next) => {
        setData(next);
        setClock(nowRef.current());
      },
      (e: unknown) => setError(e instanceof Error ? e : new Error(String(e))),
    );
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [sessionId, refresh]);

  // Live updates from other phones.
  const gameKind = data?.session.game_kind;
  useEffect(() => {
    if (!gameKind) return;
    const tables = [...new Set(gamesForSession({ game_kind: gameKind }).flatMap((g) => g.realtimeTables ?? []))];
    let pending: ReturnType<typeof setTimeout> | null = null;
    const onChange = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => void refresh(), 250); // several changes at once -> one reload
    };
    let channel = supabase.channel(liveChannelName(sessionId));
    for (const table of [...tables, 'session_players', 'session_cohosts']) {
      channel = channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `session_id=eq.${sessionId}` }, onChange);
    }
    channel = channel.on('postgres_changes', { event: '*', schema: 'public', table: 'sessions', filter: `id=eq.${sessionId}` }, onChange);
    channel.subscribe();
    return () => {
      if (pending) clearTimeout(pending);
      void supabase.removeChannel(channel);
    };
  }, [gameKind, sessionId, refresh]);

  // The timer.
  const partial = !!data && data.numbers !== 'full' && data.session.status === 'live';
  useEffect(() => {
    const t = setInterval(() => {
      setClock(nowRef.current());
      // Changes to seats you can't read don't arrive live, so look again now and then.
      if (partial) void refresh();
    }, TICK_MS);
    return () => clearInterval(t);
  }, [partial, refresh]);

  const elapsed = data
    ? formatElapsed(new Date(data.session.started_at), data.session.ended_at ? new Date(data.session.ended_at) : clock)
    : '0:00';
  return { data, error, elapsed, refresh };
}
