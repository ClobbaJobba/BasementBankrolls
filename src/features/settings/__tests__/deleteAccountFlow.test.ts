import { Alert } from 'react-native';

import { deleteAccount } from '../../../api/account';
import { reauthenticateWithApple } from '../../../lib/appleSignIn';
import { runDeleteAccountFlow, usesApple } from '../deleteAccountFlow';

jest.mock('../../../api/account', () => ({ deleteAccount: jest.fn() }));
jest.mock('../../../lib/appleSignIn', () => ({ reauthenticateWithApple: jest.fn() }));

const reauth = reauthenticateWithApple as jest.Mock;
const del = deleteAccount as jest.Mock;
const signOut = jest.fn().mockResolvedValue(undefined);

/** Makes the typed-confirmation prompt answer with this text (or cancel). */
function typeIntoPrompt(text: string | null) {
  jest.spyOn(Alert, 'prompt').mockImplementation((_t, _m, buttons) => {
    const list = buttons as { text: string; onPress?: (v?: string) => void }[];
    if (text === null) list.find((b) => b.text === 'Cancel')?.onPress?.();
    else list.find((b) => b.text === 'Delete')?.onPress?.(text);
  });
}

beforeEach(() => {
  jest.restoreAllMocks();
  reauth.mockReset();
  del.mockReset();
  signOut.mockClear();
});

test('typing DELETE, confirming with Apple, then deleting signs you out', async () => {
  typeIntoPrompt('DELETE');
  reauth.mockResolvedValue({ status: 'ok', authorizationCode: 'code1' });
  del.mockResolvedValue(undefined);
  expect(await runDeleteAccountFlow(signOut, true)).toBe('deleted');
  expect(del).toHaveBeenCalledWith('code1');
  expect(signOut).toHaveBeenCalled();
});

test('typing anything else deletes nothing', async () => {
  typeIntoPrompt('delete me');
  expect(await runDeleteAccountFlow(signOut, true)).toBe('not_confirmed');
  expect(reauth).not.toHaveBeenCalled();
});

test('cancelling is quiet', async () => {
  typeIntoPrompt(null);
  expect(await runDeleteAccountFlow(signOut, true)).toBe('cancelled');
});

test('a failed delete keeps you signed in', async () => {
  typeIntoPrompt('DELETE');
  reauth.mockResolvedValue({ status: 'ok', authorizationCode: 'code1' });
  del.mockRejectedValue(new Error('x'));
  expect(await runDeleteAccountFlow(signOut, true)).toBe('failed');
  expect(signOut).not.toHaveBeenCalled();
});

test('email accounts delete without asking Apple', async () => {
  typeIntoPrompt('DELETE');
  del.mockResolvedValue(undefined);
  expect(await runDeleteAccountFlow(signOut, false)).toBe('deleted');
  expect(reauth).not.toHaveBeenCalled();
  expect(del).toHaveBeenCalledWith(undefined);
});

test('usesApple reads the linked sign-in providers', () => {
  expect(usesApple({ app_metadata: { provider: 'email', providers: ['email', 'apple'] } })).toBe(true);
  expect(usesApple({ app_metadata: { provider: 'email', providers: ['email'] } })).toBe(false);
  expect(usesApple({ app_metadata: { provider: 'apple' } })).toBe(true);
  expect(usesApple(null)).toBe(false);
});
