import { supabase } from '../lib/supabase';
import { addKnownErrors, ApiError, unwrap } from './rpc';

addKnownErrors(['invalid_user', 'invalid_reason']);

/**
 * Permanently deletes the signed-in account through the delete-account Edge Function.
 * Past results stay in group history under your name, unlinked from you.
 * Apple accounts pass a fresh Apple authorization code so the server can revoke it.
 */
export async function deleteAccount(authorizationCode?: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke<{ deleted?: boolean }>('delete-account', {
    body: authorizationCode ? { authorizationCode } : {},
  });
  if (error || !data?.deleted) throw new ApiError('delete_failed', error?.message);
}

export async function blockUser(userId: string): Promise<void> {
  unwrap(await supabase.rpc('block_user', { p_user: userId }));
}

export async function unblockUser(userId: string): Promise<void> {
  unwrap(await supabase.rpc('unblock_user', { p_user: userId }));
}

export async function reportUser(userId: string, reason: string): Promise<void> {
  unwrap(await supabase.rpc('report_user', { p_user: userId, p_reason: reason }));
}

/** People you've blocked, newest first. They're shown by username only. */
export async function listBlockedPeople(): Promise<{ id: string; username: string }[]> {
  const rows = unwrap(
    await supabase.from('blocks').select('blocked_id, person:profiles!blocks_blocked_id_fkey(username)').order('created_at', { ascending: false }),
  );
  return rows.map((r) => ({ id: r.blocked_id, username: r.person?.username ?? 'unknown' }));
}

/** Ids of people you've blocked. */
export async function listBlockedIds(): Promise<string[]> {
  const rows = unwrap(await supabase.from('blocks').select('blocked_id'));
  return rows.map((r) => r.blocked_id);
}
