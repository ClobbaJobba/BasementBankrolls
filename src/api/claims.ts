import { supabase } from '../lib/supabase';
import { addKnownErrors, unwrap } from './rpc';

addKnownErrors(['not_found', 'both_in_session', 'not_allowed']);

/** A member saying a guest was them before they had an account, waiting for an owner or admin. */
export interface GuestClaim {
  groupId: string;
  groupName: string;
  userId: string;
  userName: string;
  guestId: string;
  guestName: string;
}

/** Claims you can see, oldest first: your own, and everyone's in groups you own or admin. Pass a group for just that one. */
export async function listGuestClaims(groupId?: string): Promise<GuestClaim[]> {
  let query = supabase
    .from('guest_claims')
    .select(
      'group_id, user_id, guest_id, guest:group_guests!guest_claims_guest_id_fkey(display_name, group:groups!group_guests_group_id_fkey(name)), member:profiles!guest_claims_user_id_fkey(display_name)',
    )
    .order('created_at');
  if (groupId) query = query.eq('group_id', groupId);
  const rows = unwrap(await query);
  return rows.map((r) => ({
    groupId: r.group_id,
    groupName: r.guest?.group?.name ?? '',
    userId: r.user_id,
    userName: r.member?.display_name ?? 'Someone',
    guestId: r.guest_id,
    guestName: r.guest?.display_name ?? 'a guest',
  }));
}

/** "That was me": asks for this guest's history, replacing any claim you had in that group. */
export async function claimGuest(guestId: string): Promise<void> {
  unwrap(await supabase.rpc('claim_guest', { p_guest: guestId }));
}

/** Takes back your claim, or (owners and admins) says no to someone's. Confirming one is `mergeGuest`. */
export async function dropGuestClaim(groupId: string, userId: string): Promise<void> {
  unwrap(await supabase.rpc('drop_guest_claim', { p_group: groupId, p_user: userId }));
}
