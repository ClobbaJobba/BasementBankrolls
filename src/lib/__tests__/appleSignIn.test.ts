import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';

import { signInWithApple } from '../appleSignIn';
import { supabase } from '../supabase';

jest.mock('expo-apple-authentication', () => ({
  signInAsync: jest.fn(),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));
jest.mock('expo-crypto', () => ({
  randomUUID: jest.fn(() => 'raw-nonce'),
  digestStringAsync: jest.fn(async () => 'hashed-nonce'),
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
}));
jest.mock('../supabase', () => ({ supabase: { auth: { signInWithIdToken: jest.fn() } } }));

const appleSignIn = AppleAuthentication.signInAsync as jest.Mock;
const idToken = supabase.auth.signInWithIdToken as jest.Mock;

beforeEach(() => {
  appleSignIn.mockReset();
  idToken.mockReset();
});

test('sends Apple the hashed nonce and Supabase the raw nonce', async () => {
  appleSignIn.mockResolvedValue({ identityToken: 'apple-token', fullName: { givenName: 'Lucas', familyName: 'W' } });
  idToken.mockResolvedValue({ data: {}, error: null });

  const result = await signInWithApple();

  expect(Crypto.digestStringAsync).toHaveBeenCalledWith('SHA-256', 'raw-nonce');
  expect(appleSignIn).toHaveBeenCalledWith(expect.objectContaining({ nonce: 'hashed-nonce' }));
  expect(idToken).toHaveBeenCalledWith({ provider: 'apple', token: 'apple-token', nonce: 'raw-nonce' });
  expect(result).toEqual({ status: 'signed_in', suggestedName: 'Lucas W' });
});

test('cancelling the Apple sheet is not an error', async () => {
  appleSignIn.mockRejectedValue(Object.assign(new Error('canceled'), { code: 'ERR_REQUEST_CANCELED' }));
  await expect(signInWithApple()).resolves.toEqual({ status: 'cancelled' });
  expect(idToken).not.toHaveBeenCalled();
});

test('a Supabase failure is reported', async () => {
  appleSignIn.mockResolvedValue({ identityToken: 'apple-token', fullName: null });
  idToken.mockResolvedValue({ data: null, error: { message: 'Provider is not enabled' } });
  await expect(signInWithApple()).resolves.toEqual({ status: 'failed' });
});
