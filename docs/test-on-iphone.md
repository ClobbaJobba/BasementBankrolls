# Testing on your iPhone without an Apple Developer account

You can run the app on your own iPhone today with **Expo Go**, a free App Store app that
loads the app's code from your laptop over Wi-Fi. No $99 Apple account is needed.

What works in Expo Go: everything except **Sign in with Apple**. Apple only issues sign-in
tokens to the real app, so inside Expo Go the sign-in screen shows email sign-in only
(type your email, get a 6-digit code, type it in). Email sign-in is a normal, permanent
way into the app, so the account you make now keeps working later.

## 1. One-time setup (about 15 minutes)

1. **Expo account** (free): sign up at [expo.dev/signup](https://expo.dev/signup).
   Expo Go now needs you signed in on both the phone and the laptop, with the same account.
2. **iPhone**: install **Expo Go** from the App Store, open it, tap the avatar at the top
   right and sign in with that Expo account.
3. **Laptop**, in `Documents\BasementBankrolls`:
   - `git pull` and `npm install`
   - `npx expo login` (same Expo account)
4. **Point the app at your Supabase project.** Copy `.env.example` to `.env` and fill in the
   two values from Supabase dashboard > Project Settings > API: the Project URL and the
   **publishable** key (starts `sb_publishable_`). Never put the secret key in `.env`.
5. **Put the database into your Supabase project** (this changes your hosted project, which
   is empty today, so nothing is lost):
   - `npx supabase login`
   - `npx supabase link` and pick your project. It asks for your database password; type
     it in the terminal only.
   - `npx supabase db push` and answer `Y`.
6. **Make the sign-in email show the code.** Supabase dashboard > Authentication > Emails
   (Templates). In both **Magic Link** and **Confirm signup**, set the subject to
   `Your Basement Bankrolls sign-in code` and the body to:

   ```html
   <h2>Your Basement Bankrolls sign-in code</h2>
   <p>Enter this code in the app to sign in:</p>
   <p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
   <p>It expires in 1 hour. If you didn't ask for it, you can ignore this email.</p>
   ```

   Then Authentication > Sign In / Providers > Email: make sure Email is **enabled**, and
   check the **Email OTP length** is 6.

## 2. Each time you want to test

1. Laptop and iPhone on the **same Wi-Fi**.
2. In `Documents\BasementBankrolls`: `npm run start:go`
3. Scan the QR code with the iPhone **Camera** app; it opens in Expo Go.
   If the phone can't connect (some school or office Wi-Fi blocks it), stop with Ctrl+C
   and run `npx expo start --go --tunnel` instead.
4. Save a file on the laptop and the phone reloads by itself.

## 3. Limits to know about

- **Who can get a code.** Supabase's built-in email sender only emails addresses on your
  Supabase team, and only about **2 emails an hour** for the whole project. That's fine for
  you alone. To let friends sign in, add them to your Supabase team (Organization settings
  > Team) or, better, connect a free email sender like Resend under Authentication >
  Emails > SMTP Settings. A custom sender is required before release anyway.
- **Photos.** Picking from your photo library works in Expo Go.
- **Friends testing on their phones.** Each friend needs Expo Go, the same Wi-Fi or the
  tunnel, and your laptop running. For a crew test, TestFlight (see `release-checklist.md`)
  is much easier once you have the Apple account.
