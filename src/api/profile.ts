import { supabase } from '../lib/supabase';
import { toApiError, unwrap } from './rpc';
import type { Profile } from './types';

/** The signed-in user's profile, or null if they haven't picked a username yet. */
export async function getMyProfile(): Promise<Profile | null> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError) throw toApiError(userError);
  const user = userData.user;
  if (!user) return null;
  return unwrap(await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle());
}

/** Claims (or changes) the signed-in user's username. Throws ApiError('username_taken') if it's taken. */
export async function claimUsername(username: string, displayName: string): Promise<Profile> {
  return unwrap(await supabase.rpc('claim_username', { p_username: username, p_display_name: displayName }));
}
