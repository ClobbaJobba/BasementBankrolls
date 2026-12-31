# Getting v1 onto your phone (TestFlight)

> Just want to try it on your own iPhone first, with no Apple account? See `test-on-iphone.md`.

Everything that can be done without your accounts is done. These steps need you, in this order. Each one says where to do it.

## 1. Accounts (one-time)
- [ ] **Apple Developer Program** ($99/year): [developer.apple.com/programs/enroll](https://developer.apple.com/programs/enroll). Approval can take a day or two.
- [ ] **Expo account** (free): [expo.dev/signup](https://expo.dev/signup). Then on your laptop, in `Documents\BasementBankrolls`: `npx eas-cli login`.
- [ ] Decide the **bundle ID**. It's `com.basementbankrolls.app` in `app.json` now; change it before the first build if you want something else, because it can't change after the app is in App Store Connect.

## 2. Supabase (your hosted project)
- [ ] Link the folder to your project: `npx supabase link` (pick your project).
- [ ] Apply the database: `npx supabase db push`. This runs every file in `supabase/migrations/` in order.
- [ ] Turn on Sign in with Apple and add the client ID: see `docs/setup-sign-in-with-apple.md` sections 1 and 2.
- [ ] Email sign-in: a custom email sender and the two templates that show the code (`docs/test-on-iphone.md` steps 1.6 and 1.7).
- [ ] For release, move the email sender from Gmail to one on your own domain (e.g. Resend with a verified domain).
- [x] Account deletion function (`delete-account`): deployed on December 31, 2026. If its code changes, deploy it again with `npx supabase functions deploy delete-account`.
- [ ] Account deletion, Apple's part: create the Apple key and set the four secrets (section 4 of the same doc). Until then, deleting an account works but doesn't tell Apple.

## 3. Privacy policy
- [ ] Turn on GitHub Pages once: repo Settings > Pages > Source: **GitHub Actions**. Then run the *Privacy policy page* workflow (Actions tab > Run workflow). It publishes `docs/privacy.md`, and only that file, to https://clobbajobba.github.io/BasementBankrolls/privacy/ (`PRIVACY_POLICY_URL` in `src/lib/links.ts`), and republishes it whenever the file changes on main.
- [ ] Use that URL as the Privacy Policy URL in App Store Connect and fill in a support email on the App Store page.
- [ ] Put the same support email in `SUPPORT_EMAIL` in `src/lib/links.ts`. Settings shows *Email us* once it's there. The file is public, so use an address made for the app, not your own.

## 4. Build and upload
Run these in `Documents\BasementBankrolls`. The first four are one-time.

- [ ] **Connect the folder to Expo:** `npx eas-cli@latest init`. It writes the project's id into `app.json`. Notifications need it.
- [ ] **Turn on quick updates:** `npx eas-cli@latest update:configure`. It fills in the update address and runtime version in `app.json`, and a channel for each kind of build in `eas.json`. This has to happen **before the first build**: a build without it can never receive one.
- [ ] **Give Expo your Supabase settings.** They're in `.env` on your laptop, which never leaves it. Copy the two values from there:
  ```
  npx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_URL --value "<your value>" --environment production --visibility plaintext
  npx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value "<your value>" --environment production --visibility plaintext
  ```
  The key must be the one that starts with `sb_publishable_`. Never put the `sb_secret_` one here. If either is missing, the build stops and says so (`scripts/check-build-env.mjs`), instead of making an app that crashes as it opens. For a `preview` build, run both again with `--environment preview`.
- [ ] **Commit** what those commands changed in `app.json` and `eas.json`, and push it.
- [ ] `npx eas-cli@latest build --platform ios --profile production`. The first time, let EAS sign in to your Apple account and create the certificates for you. Say yes when it offers to set up **Push Notifications** and make a push key, or no notifications will arrive.
- [ ] `npx eas-cli@latest submit --platform ios --latest`. It uploads to App Store Connect, where it appears under TestFlight after Apple processes it (usually 10 to 30 minutes).
- [ ] **Try notifications** with two phones: turn them on from the card on Games, then have the other person buy in to a game you host.

## 5. App Store Connect
- [ ] App Privacy answers: Data linked to you = User ID, Email (if shared), Name (display name), Phone number (if added for Zelle), Device ID (the phone's notification address), Other financial info (Venmo username, if added), Other user content (game records). Used for App Functionality only. No tracking.
- [ ] Age rating questionnaire. Note: the app tracks real-money home games but isn't a gambling service; answer the gambling questions honestly ("simulated gambling: none"; it doesn't take bets).
- [ ] TestFlight > add your home game crew as **external testers** by email (or a public link). The first build for external testers goes through a short Apple beta review, usually under a day.

## 6. Fixing something after a build is out
**A quick update** goes straight to phones that already have the app: no build, no upload, no Apple review. From `main`, with the fix merged and tests passing:

```
npx eas-cli@latest update --channel production --environment production --message "What you fixed"
```

A phone downloads it the next time the app opens and uses it the time after that, so close the app fully and open it twice to see it. Don't leave out `--environment production`: that's what puts your Supabase settings in the update.

| Quick update is enough | Needs a new build (section 4, the last steps) |
|---|---|
| Wording, layout, colours, bugs in screens, new screens | A new package with iPhone code in it, or a new Expo version |
| Pictures that are inside the app | The app's icon, name, splash screen or permissions (anything in `app.json`) |

When a change needs a new build, also raise `version` in `app.json` (1.0.0 to 1.1.0) **in the same change**. Quick updates only go to builds with the same version, so an old build never gets an update it can't run.

- **Undo a bad one:** `npx eas-cli@latest update:rollback`.
- **Database changes are separate:** they go out with `npx supabase db push`, and reach everyone at once, whatever version they're on. Push the database first, then the update.
- Apple allows this for fixes and small improvements. Something that changes what the app is for should go through a normal build and review.

## 7. Reading reports
Apple expects reports to be looked at within a day or so. They're in the Supabase dashboard under **Table Editor > reports**: who sent it, who it's about, and what they said. A report about a comment includes the comment and its id, so you can find it in `post_comments` and delete it. To add a word to the filter, add a row to `private.blocked_words` with the SQL editor: `insert into private.blocked_words (word) values ('word');`.
