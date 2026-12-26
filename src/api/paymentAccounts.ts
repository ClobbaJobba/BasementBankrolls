import { supabase } from '../lib/supabase';
import { addKnownErrors, unwrap } from './rpc';

addKnownErrors(['invalid_venmo', 'invalid_zelle']);

/** How to pay someone. Zelle is an email, or a US phone number as its 10 digits. */
export interface PaymentAccounts {
  venmo: string | null;
  zelle: string | null;
}

/**
 * How to pay someone, or your own. Null when they haven't added anything, or you aren't
 * allowed to see it (friends can, and people with money to pay each other from a game).
 */
export async function getPaymentAccounts(userId: string): Promise<PaymentAccounts | null> {
  return unwrap(await supabase.from('payment_accounts').select('venmo, zelle').eq('user_id', userId).maybeSingle());
}

/** The same for several people at once, by user id. Anyone with nothing you can see is left out. */
export async function listPaymentAccounts(userIds: string[]): Promise<Record<string, PaymentAccounts>> {
  if (userIds.length === 0) return {};
  const rows = unwrap(await supabase.from('payment_accounts').select('user_id, venmo, zelle').in('user_id', userIds));
  return Object.fromEntries(rows.map(({ user_id, ...accounts }) => [user_id, accounts]));
}

/** Saves your Venmo username and your Zelle phone or email. Blank clears one. */
export async function setPaymentAccounts(venmo: string, zelle: string): Promise<void> {
  unwrap(await supabase.rpc('set_payment_accounts', { p_venmo: venmo, p_zelle: zelle }));
}
