import { supabase } from '../lib/supabase';
import { unwrap } from './rpc';

/** The kinds of notification you can switch off (the database checks this list too). */
export const PUSH_KINDS = ['nights', 'live', 'debts', 'people'] as const;
export type PushKind = (typeof PUSH_KINDS)[number];

/** Sends this phone's notifications to whoever is signed in. The time zone is for the times written in them. */
export async function savePushToken(token: string, timeZone: string): Promise<void> {
  unwrap(await supabase.rpc('save_push_token', { p_token: token, p_time_zone: timeZone }));
}

export async function removePushToken(token: string): Promise<void> {
  unwrap(await supabase.rpc('remove_push_token', { p_token: token }));
}

/** The kinds you've switched off. */
export async function getMutedPush(): Promise<PushKind[]> {
  // No row until you've switched something off.
  const [row] = unwrap(await supabase.from('push_settings').select('muted'));
  return PUSH_KINDS.filter((k) => row?.muted.includes(k));
}

export async function setMutedPush(muted: readonly PushKind[]): Promise<void> {
  unwrap(await supabase.rpc('set_push_muted', { p_muted: [...muted] }));
}
