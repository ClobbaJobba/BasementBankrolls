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

/** Saves your Venmo username and your Zelle phone or email. Blank clears one. */
export async function setPaymentAccounts(venmo: string, zelle: string): Promise<void> {
  unwrap(await supabase.rpc('set_payment_accounts', { p_venmo: venmo, p_zelle: zelle }));
}
