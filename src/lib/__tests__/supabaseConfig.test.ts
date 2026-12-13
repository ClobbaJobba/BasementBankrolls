import { readSupabaseConfig } from '../supabaseConfig';

describe('readSupabaseConfig', () => {
  test('reads the URL and publishable key', () => {
    expect(
      readSupabaseConfig({
        EXPO_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co',
        EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'pk_123',
      }),
    ).toEqual({ url: 'https://abc.supabase.co', publishableKey: 'pk_123' });
  });

  test('throws a clear message naming the missing variables', () => {
    expect(() => readSupabaseConfig({})).toThrow(
      'Missing EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env and fill them in.',
    );
  });

  test('treats blank values as missing', () => {
    expect(() =>
      readSupabaseConfig({ EXPO_PUBLIC_SUPABASE_URL: ' ', EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'pk' }),
    ).toThrow('Missing EXPO_PUBLIC_SUPABASE_URL.');
  });
});
