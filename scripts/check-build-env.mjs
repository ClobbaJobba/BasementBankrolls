// Runs on Expo's build servers after `npm install` (the "eas-build-post-install" script in package.json).
// The Supabase settings live in .env on your laptop, which is never uploaded. Without them on Expo
// the build would succeed and the app would crash as it opens, so stop the build here instead.
const missing = ['EXPO_PUBLIC_SUPABASE_URL', 'EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY'].filter((name) => !process.env[name]?.trim());
if (missing.length > 0) {
  console.error(`Missing ${missing.join(' and ')}. Add them to your Expo project: docs/release-checklist.md, section 4.`);
  process.exit(1);
}
if (process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY.trim().startsWith('sb_secret_')) {
  console.error('EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY holds the secret key. It must be the one that starts with sb_publishable_.');
  process.exit(1);
}
console.log('Supabase settings found.');
