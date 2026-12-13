import { supabase } from './supabase';

/**
 * Supabase lets a project choose a code length from 6 to 10 digits (8 is the hosted default,
 * 6 in supabase/config.jsonc), so the app accepts anything in that range.
 */
export const EMAIL_CODE_MIN = 6;
export const EMAIL_CODE_MAX = 10;

/** A loose check: something@something.something, no spaces. The email itself is the real test. */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/** Keeps only digits, up to the longest code, so pasted codes like "123 456" still work. */
export function cleanCode(code: string): string {
  return code.replace(/\D/g, '').slice(0, EMAIL_CODE_MAX);
}

/** True when the code is long enough to send for checking. */
export function isCompleteCode(code: string): boolean {
  return cleanCode(code).length >= EMAIL_CODE_MIN;
}

export type SendCodeResult = 'sent' | 'invalid_email' | 'too_many' | 'failed';

/**
 * Emails a one-time sign-in code. New emails get an account automatically,
 * so there's no separate "sign up" step, just like Sign in with Apple.
 */
export async function sendEmailCode(email: string): Promise<SendCodeResult> {
  if (!isValidEmail(email)) return 'invalid_email';
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: { shouldCreateUser: true },
  });
  if (!error) return 'sent';
  return error.status === 429 ? 'too_many' : 'failed';
}

export type VerifyCodeResult = 'signed_in' | 'wrong_code' | 'failed';

/** Checks the code from the email. On success Supabase stores the session and the app moves on. */
export async function verifyEmailCode(email: string, code: string): Promise<VerifyCodeResult> {
  const token = cleanCode(code);
  if (token.length < EMAIL_CODE_MIN) return 'wrong_code';
  const { error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token, type: 'email' });
  if (!error) return 'signed_in';
  // Supabase answers 401/403 with "Token has expired or is invalid" for a bad or old code.
  return error.status === 401 || error.status === 403 ? 'wrong_code' : 'failed';
}
