// Runs before every test file. Gives the Supabase client harmless placeholder settings
// so modules that import it can load. Tests never talk to a real server.
process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://test-project.supabase.co';
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test';
