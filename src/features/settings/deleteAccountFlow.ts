import type { User } from '@supabase/supabase-js';
import { Alert } from 'react-native';

import { deleteAccount } from '../../api/account';
import { reauthenticateWithApple } from '../../lib/appleSignIn';

export const DELETE_WORD = 'DELETE';

/** Asks the person to type DELETE. */
export function confirmDeleteTyped(): Promise<'ok' | 'wrong' | 'cancelled'> {
  return new Promise((resolve) =>
    Alert.prompt(
      'Delete your account?',
      `This can't be undone. Your profile and groups membership are removed; past results stay in each group's history under your name. Type ${DELETE_WORD} to confirm.`,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve('cancelled') },
        { text: 'Delete', style: 'destructive', onPress: (text?: string) => resolve(text?.trim() === DELETE_WORD ? 'ok' : 'wrong') },
      ],
      'plain-text',
    ),
  );
}

export type DeleteFlowResult = 'deleted' | 'cancelled' | 'not_confirmed' | 'apple_failed' | 'failed';

/** True when this account has an Apple ID linked, so deleting it must also disconnect Apple. */
export function usesApple(user: Pick<User, 'app_metadata'> | null | undefined): boolean {
  const providers = user?.app_metadata?.providers as unknown;
  if (Array.isArray(providers)) return providers.includes('apple');
  return user?.app_metadata?.provider === 'apple';
}

/**
 * Typed confirmation, then (for Apple accounts) Apple re-sign-in, then the delete call.
 * Email accounts skip the Apple step: there's no Apple link to revoke.
 */
export async function runDeleteAccountFlow(signOut: () => Promise<void>, withApple: boolean): Promise<DeleteFlowResult> {
  const typed = await confirmDeleteTyped();
  if (typed === 'cancelled') return 'cancelled';
  if (typed === 'wrong') return 'not_confirmed';
  let authorizationCode: string | undefined;
  if (withApple) {
    const apple = await reauthenticateWithApple();
    if (apple.status === 'cancelled') return 'cancelled';
    if (apple.status === 'failed') return 'apple_failed';
    authorizationCode = apple.authorizationCode;
  }
  try {
    await deleteAccount(authorizationCode);
  } catch {
    return 'failed';
  }
  await signOut();
  return 'deleted';
}
