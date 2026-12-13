# Basement Bankrolls

An iPhone app for tracking poker bankrolls and home game stats with friends.

Built with [Expo](https://expo.dev) (React Native + TypeScript) and [Supabase](https://supabase.com) (database, sign-in and live updates).

## Where things live

| Folder | What's in it |
| --- | --- |
| `src/app/` | Screens. Every file here is a screen (Expo Router). |
| `src/lib/` | Shared helpers, such as the Supabase connection. |
| `src/**/__tests__/` | Automated tests. |
| `supabase/` | Database setup: config now, migrations and database tests in later tasks. |
| `assets/` | App icon and splash screen images. |

## First-time setup (Windows, macOS or Linux)

1. Install [Node.js](https://nodejs.org) (the LTS version).
2. In this folder, run `npm install`.
3. Copy `.env.example` to `.env` and fill in your Supabase project URL and publishable key
   (Supabase dashboard > Project Settings > API).

## Everyday commands

| Command | What it does |
| --- | --- |
| `npm test` | Runs all automated tests once. |
| `npm run typecheck` | Checks the TypeScript types. |
| `npm run lint` | Checks code style. |
| `npm start` | Starts the dev server so the app can load on your iPhone. |

## Running on your iPhone

Because the app uses Sign in with Apple and the secure keychain, it runs in a **development build** rather than the Expo Go app:

1. Create a free [Expo account](https://expo.dev/signup), then run `npx eas-cli@latest login`.
2. Run `npx eas-cli@latest build --profile development --platform ios` and follow the prompts
   (it asks you to sign in with your Apple ID; installing on a real iPhone needs the Apple Developer Program).
3. Install the build on your phone from the link EAS gives you, run `npm start`, and open the app.

On the Mac you can also use the iPhone simulator with `npx expo run:ios`.

## Local database (optional, for later tasks)

The database tests use the Supabase CLI's local stack, which needs Docker Desktop:
`npx supabase start`, then `npx supabase test db`.

## Guides
- `docs/codebase-guide.md`: a plain-terms tour of the code.
- `docs/release-checklist.md`: the steps to get the app onto TestFlight (need your Apple, Expo and Supabase accounts).
- `docs/test-on-iphone.md`: try the app on your own iPhone with Expo Go and email sign-in, no Apple account needed.
- `docs/setup-sign-in-with-apple.md`: Apple and Supabase settings for sign-in and account deletion.
- `docs/test-players.md`: fake test accounts for trying a session with several people on your own (testing only).
- `docs/adding-a-game-type.md`: how to add a new game (e.g. blackjack).
- `docs/privacy.md`: the privacy policy.
