# Turning on Sign in with Apple

The app code for Sign in with Apple is done (`src/lib/appleSignIn.ts`). Before it works on a real
iPhone, two accounts need a few settings. You only do this once.

## 1. Apple Developer (needs the $99/year Apple Developer Program)

1. Go to [developer.apple.com/account](https://developer.apple.com/account) > Certificates, Identifiers & Profiles > Identifiers.
2. Create an **App ID** with the bundle ID `com.basementbankrolls.app` (the one in `app.json`).
3. Tick **Sign in with Apple** in its capabilities and save.

(EAS can also create the App ID for you the first time you run an iOS build.)

## 2. Supabase

1. In the Supabase dashboard, open Authentication > Sign In / Providers > **Apple**.
2. Turn it on.
3. Under **Client IDs**, add `com.basementbankrolls.app`.
4. Save. For a native iPhone app, the Secret Key (for OAuth) fields can stay empty.

## 3. Try it

Build a development build (see the README), open it on your iPhone and tap **Sign in with Apple**.
The first time, the app asks you to pick a username.

## 4. Account deletion (App Store requirement)

When someone deletes their account, the `delete-account` Edge Function revokes their Apple sign-in. It needs an Apple **key** to do that:

1. developer.apple.com > Certificates, Identifiers & Profiles > **Keys** > +. Name it, tick **Sign in with Apple**, configure it with the `com.basementbankrolls.app` App ID, and download the `.p8` file (you can only download it once). Note the **Key ID**, and your **Team ID** (top right of the developer site).
2. Store them as Edge Function secrets, typed in your own terminal (never paste the key into a chat):
   ```
   npx supabase secrets set APPLE_TEAM_ID=XXXXXXXXXX APPLE_KEY_ID=YYYYYYYYYY APPLE_CLIENT_ID=com.basementbankrolls.app
   npx supabase secrets set APPLE_PRIVATE_KEY="$(cat AuthKey_YYYYYYYYYY.p8)"
   ```
   (On Windows PowerShell: `npx supabase secrets set APPLE_PRIVATE_KEY="$(Get-Content AuthKey_YYYYYYYYYY.p8 -Raw)"`.)
3. Deploy the function: `npx supabase functions deploy delete-account`.

Without these secrets the function still deletes the account and data, but logs that Apple wasn't told.
