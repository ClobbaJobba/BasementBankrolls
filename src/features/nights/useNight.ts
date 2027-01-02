import { useEffect, useRef } from 'react';

import { getGameNight, listNightPeople } from '../../api/nights';
import { supabase } from '../../lib/supabase';
import { useAsync } from '../../lib/useAsync';
import { liveChannelName } from '../sessions/useLiveSession';

/** A night and who's coming, kept up to date while the page is open as people answer on their phones. */
export function useNight(nightId: string) {
  const state = useAsync(async () => {
    const [night, people] = await Promise.all([getGameNight(nightId), listNightPeople(nightId)]);
    return { night, people };
  }, [nightId]);

  const reload = useRef(state.reload);
  useEffect(() => {
    reload.current = state.reload;
  });
  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | null = null;
    const onChange = () => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(() => void reload.current(), 250); // several answers at once -> one reload
    };
    const channel = supabase
      .channel(liveChannelName(nightId))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_night_answers', filter: `night_id=eq.${nightId}` }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_night_guests', filter: `night_id=eq.${nightId}` }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'game_nights', filter: `id=eq.${nightId}` }, onChange)
      .subscribe();
    return () => {
      if (pending) clearTimeout(pending);
      void supabase.removeChannel(channel);
    };
  }, [nightId]);

  return state;
}
