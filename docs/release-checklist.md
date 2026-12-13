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
- [ ] Email sign-in: set the two email templates to show the code (`docs/test-on-iphone.md` step 1.6).
- [ ] Connect a real email sender (Authentication > Emails > SMTP Settings, e.g. Resend's free plan). Supabase's built-in sender only emails your own team, about 2 an hour.
- [ ] Account deletion: create the Apple key, set the four secrets and deploy the function: section 4 of the same doc.

## 3. Privacy policy
- [ ] Host `docs/privacy.md` somewhere public (GitHub Pages needs a public repo or a paid plan; a free Notion page or Google Doc published to the web also works).
- [ ] Put that URL in `src/lib/links.ts` (`PRIVACY_POLICY_URL`) and fill in a support email on the App Store page.

## 4. Build and upload
- [ ] `npx eas-cli build --platform ios --profile production`. The first time, let EAS sign in to your Apple account and create the certificates for you (say yes to its questions).
- [ ] `npx eas-cli submit --platform ios --latest`. It uploads to App Store Connect, where it appears under TestFlight after Apple processes it (usually 10 to 30 minutes).

## 5. App Store Connect
- [ ] App Privacy answers: Data linked to you = User ID, Email (if shared), Name (display name), Other user content (game records). Used for App Functionality only. No tracking.
- [ ] Age rating questionnaire. Note: the app tracks real-money home games but isn't a gambling service; answer the gambling questions honestly ("simulated gambling: none"; it doesn't take bets).
- [ ] TestFlight > add your home game crew as **external testers** by email (or a public link). The first build for external testers goes through a short Apple beta review, usually under a day.

## Placeholders to replace
- App icon and splash (`assets/images/`) are a simple gold-chip placeholder.
- `PRIVACY_POLICY_URL` in `src/lib/links.ts`.
