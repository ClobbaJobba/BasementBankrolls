import { cleanCode, isValidEmail, sendEmailCode, verifyEmailCode } from '../emailSignIn';
import { supabase } from '../supabase';

jest.mock('../supabase', () => ({ supabase: { auth: { signInWithOtp: jest.fn(), verifyOtp: jest.fn() } } }));
const signInWithOtp = supabase.auth.signInWithOtp as jest.Mock;
const verifyOtp = supabase.auth.verifyOtp as jest.Mock;

beforeEach(() => {
  signInWithOtp.mockReset();
  verifyOtp.mockReset();
});

test('isValidEmail accepts normal addresses and rejects junk', () => {
  expect(isValidEmail(' lucas@example.com ')).toBe(true);
  expect(isValidEmail('lucas@example')).toBe(false);
  expect(isValidEmail('lu cas@example.com')).toBe(false);
  expect(isValidEmail('')).toBe(false);
});

test('cleanCode keeps up to 6 digits', () => {
  expect(cleanCode('123 456')).toBe('123456');
  expect(cleanCode('12-34-5678')).toBe('123456');
});

test('sendEmailCode trims, lowercases and allows new accounts', async () => {
  signInWithOtp.mockResolvedValue({ error: null });
  expect(await sendEmailCode(' Lucas@Example.com ')).toBe('sent');
  expect(signInWithOtp).toHaveBeenCalledWith({ email: 'lucas@example.com', options: { shouldCreateUser: true } });
});

test('sendEmailCode refuses a bad email without calling the server', async () => {
  expect(await sendEmailCode('nope')).toBe('invalid_email');
  expect(signInWithOtp).not.toHaveBeenCalled();
});

test('sendEmailCode reports rate limits separately', async () => {
  signInWithOtp.mockResolvedValue({ error: { status: 429 } });
  expect(await sendEmailCode('a@b.co')).toBe('too_many');
  signInWithOtp.mockResolvedValue({ error: { status: 500 } });
  expect(await sendEmailCode('a@b.co')).toBe('failed');
});

test('verifyEmailCode signs in with a 6-digit code', async () => {
  verifyOtp.mockResolvedValue({ error: null });
  expect(await verifyEmailCode('A@b.co', '123 456')).toBe('signed_in');
  expect(verifyOtp).toHaveBeenCalledWith({ email: 'a@b.co', token: '123456', type: 'email' });
});

test('verifyEmailCode treats short or rejected codes as wrong', async () => {
  expect(await verifyEmailCode('a@b.co', '123')).toBe('wrong_code');
  expect(verifyOtp).not.toHaveBeenCalled();
  verifyOtp.mockResolvedValue({ error: { status: 403 } });
  expect(await verifyEmailCode('a@b.co', '123456')).toBe('wrong_code');
});
