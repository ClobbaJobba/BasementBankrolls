import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';

import { supabase } from './supabase';

export type AppleSignInResult =
  | { status: 'signed_in'; suggestedName: string | null }
  | { status: 'cancelled' }
  | { status: 'failed' };

/**
 * Shows Apple's sign-in sheet, then signs in to Supabase with the token Apple returns.
 *
 * The "nonce" is a one-time random value that stops a stolen Apple token from being
 * replayed: Apple gets a hash of it (baked into the token), Supabase gets the original
 * and checks they match.
 */
export async function signInWithApple(): Promise<AppleSignInResult> {
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);

  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return { status: 'cancelled' };
    return { status: 'failed' };
  }

  if (!credential.identityToken) return { status: 'failed' };

  const { error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: credential.identityToken,
    nonce: rawNonce,
  });
  if (error) return { status: 'failed' };

  // Apple only shares the person's name the very first time they sign in to the app.
  const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
  return { status: 'signed_in', suggestedName: name || null };
}

export type AppleReauthResult = { status: 'ok'; authorizationCode: string } | { status: 'cancelled' } | { status: 'failed' };

/**
 * Asks Apple to confirm it's really you, and returns a fresh one-time authorization code.
 * Deleting an account needs this: the server swaps the code for a token and revokes it,
 * which disconnects the app from your Apple ID (an App Store rule).
 */
export async function reauthenticateWithApple(): Promise<AppleReauthResult> {
  try {
    const credential = await AppleAuthentication.signInAsync({ requestedScopes: [] });
    return credential.authorizationCode ? { status: 'ok', authorizationCode: credential.authorizationCode } : { status: 'failed' };
  } catch (e) {
    if ((e as { code?: string }).code === 'ERR_REQUEST_CANCELED') return { status: 'cancelled' };
    return { status: 'failed' };
  }
}
