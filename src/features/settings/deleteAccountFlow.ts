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

/** Typed confirmation, then Apple re-sign-in, then the delete call. */
export async function runDeleteAccountFlow(signOut: () => Promise<void>): Promise<DeleteFlowResult> {
  const typed = await confirmDeleteTyped();
  if (typed === 'cancelled') return 'cancelled';
  if (typed === 'wrong') return 'not_confirmed';
  const apple = await reauthenticateWithApple();
  if (apple.status === 'cancelled') return 'cancelled';
  if (apple.status === 'failed') return 'apple_failed';
  try {
    await deleteAccount(apple.authorizationCode);
  } catch {
    return 'failed';
  }
  await signOut();
  return 'deleted';
}
