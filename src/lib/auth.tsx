import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { getMyProfile } from '../api/profile';
import type { Profile } from '../api/types';
import { supabase } from './supabase';

interface AuthState {
  /** True until we know whether someone is signed in. */
  loading: boolean;
  session: Session | null;
  /** Null when signed out, or signed in but no username chosen yet. */
  profile: Profile | null;
  /** Name Apple shared at first sign-in, used to pre-fill the display name. */
  suggestedName: string | null;
  setSuggestedName(name: string | null): void;
  /** Reloads the profile. Resolves false if it couldn't be loaded, so screens can say so. */
  refreshProfile(): Promise<boolean>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

/** Keeps track of who is signed in and their profile, for every screen. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [suggestedName, setSuggestedName] = useState<string | null>(null);

  const refreshProfile = useCallback(async () => {
    try {
      setProfile(await getMyProfile());
      return true;
    } catch {
      setProfile(null);
      return false;
    }
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      if (data.session) await refreshProfile();
      if (active) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (next) {
        // Load the profile outside the auth callback, as Supabase recommends.
        setTimeout(() => void refreshProfile(), 0);
      } else {
        setProfile(null);
      }
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [refreshProfile]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const value = useMemo(
    () => ({ loading, session, profile, suggestedName, setSuggestedName, refreshProfile, signOut }),
    [loading, session, profile, suggestedName, refreshProfile, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
