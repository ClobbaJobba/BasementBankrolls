# Basement Bankrolls Codebase Guide

A plain-terms tour of the code in `ClobbaJobba/BasementBankrolls` (on your laptop: `Documents\BasementBankrolls`). It's written for someone who knows programming basics (functions, types, SQL tables) but is new to mobile apps. It gets updated as each task lands. The product plan, build plan and build log live in Lucas's Obsidian vault; a copy of this guide is kept there too.

## The big picture
There are two halves:

1. **The app** (TypeScript, React Native, Expo) runs on the iPhone. It draws the screens and reacts to taps.
2. **The backend** (Supabase) runs in the cloud. It's a Postgres database with sign-in, live updates and security rules built in.

The app talks to the database directly through the Supabase client library. There is no custom server in the middle. That only works safely because:
- **Row-level security (RLS)** decides, inside the database, which rows each signed-in user can read.
- **Anything that changes money or membership goes through database functions (RPCs)** that check the rules before writing. The app never inserts into the money tables directly.

```
iPhone app (src/)  ──supabase-js──>  Supabase: Auth + Postgres (+RLS, RPCs) + Realtime
```

## Folder map
| Path | What lives there | Analogy |
|---|---|---|
| `src/app/` | **Routes only.** The five tabs, in order, are Feed (`(tabs)/feed.tsx`), Stats (`(tabs)/stats.tsx`: your bankroll for a time frame with an All / Groups / Personal filter, from `features/stats/StatsScreen.tsx`; graphs go here later), Logs (`(tabs)/logs.tsx`, from `features/logs/LogsScreen.tsx`: *Your logs* plus *New log*, which opens `log/[id].tsx`), Groups (`(tabs)/index.tsx`, from `features/home/HomeScreen.tsx`: join or create a group, and each group with its member count and names) and Account (`(tabs)/account.tsx`, from `features/people/PeopleScreen.tsx`: your profile, requests, and friends with an *Add friends* button that opens `find-people.tsx` (`features/people/FindPeopleScreen.tsx`, the username search)); Settings opens from the gear on your profile card. A session is `session/[id]/index.tsx`, and `session/[id]/wrap-up.tsx` is the screen that opens after you cash out (or leave flips) for your note and photos. Each file is a screen and its file path is its URL (Expo Router, "file-based routing", like Next.js). `_layout.tsx` wraps the screens below it. Folders in brackets like `(tabs)` group screens without adding to the URL. Every file here becomes a route, so these files just re-export a screen from `src/features/`. | The website's URL map |
| `src/features/<feature>/` | The actual screens, grouped by feature (auth, home, settings, ...), each with its tests. | The pages themselves |
| `src/api/` | Functions that talk to the database (one file per feature), the error-code helper `rpc.ts`, and the generated `database.types.ts`. | The data access layer |
| `src/games/<kind>/` | One folder per game type (plug-in): its maths and, later, its screens. `registry.ts` lists them. | Plug-ins |
| `src/lib/` | Plain helpers with no screens: the Supabase connection, sign-in, money, time and results maths, username rules. | A utilities library |
| `src/ui/` | Reusable look-and-feel pieces: `Screen`, `Button`, `TextField`, `Title`, colours in `theme.ts`. | A design system |
| `docs/` | Setup guides (Sign in with Apple, account deletion secrets), `release-checklist.md` (the steps to TestFlight that need your accounts), `test-on-iphone.md` (Expo Go testing, no Apple account), `privacy.md`, and `adding-a-game-type.md`. | |
| `src/**/__tests__/` | Jest unit tests, next to the code they test. | |
| `supabase/migrations/` | SQL files that build the database, run in filename order. Each is a permanent step; to change something, you add a new migration rather than editing an old one. | Version control for the database structure |
| `supabase/tests/` | Database tests written in SQL with pgTAP. They run inside a transaction that's rolled back, so they leave nothing behind. | Unit tests for the database |
| `supabase/config.jsonc` | Settings for the local copy of Supabase used in development, including the sign-in code email (`supabase/templates/email-code.html`). | |
| `scripts/` | Laptop-only tools that never ship in the app. `test-players.mjs` runs fake accounts for testing sessions alone (`docs/test-players.md`). Its secret key lives in the git-ignored `scripts/test-players.env`. | Dev tools |
| `assets/` | App icon and splash images. | |
| `app.json` | App identity: name, iPhone bundle ID, permissions such as Sign in with Apple. | The app's passport |
| `eas.json` | Build profiles for Expo's cloud build service (development, preview, production). | |
| `package.json` | Libraries the app uses, plus the `npm run ...` commands. | |
| `supabase/functions/` | *Edge Functions*: small TypeScript programs that run on Supabase's servers (in Deno, not on the phone). Only `delete-account` so far. They can hold secrets the app must never have. | Back-end endpoints |
| `.env` (not in git) | Your Supabase URL and publishable key. `.env.example` shows its shape. | |
| `AGENTS.md` | Rules for AI coding assistants working in the repo. | |

## Key files so far
- **`src/lib/supabase.ts`**: creates the one Supabase client the whole app shares. It stores the sign-in session in the iPhone keychain (secure storage) and refreshes the sign-in token only while the app is open.
- **`src/lib/chunkedSecureStore.ts`**: the keychain only reliably holds about 2 KB per item, and a Supabase session can be bigger. This file splits a long value into numbered pieces (`key.0`, `key.1`, ...) and stores the count in `key.count`. Reading glues the pieces back together. It's a small example of the **adapter pattern**: supabase-js expects a `getItem/setItem/removeItem` storage interface, and this file provides one on top of SecureStore.
- **`src/lib/supabaseConfig.ts`**: reads the two environment variables and fails with a clear message if they're missing.
- **`src/lib/auth.tsx`**: a React *context* (a value every screen can read without passing it down by hand) holding the session and profile. `useAuth()` reads it.
- **`src/app/_layout.tsx`**: the root. It uses `Stack.Protected` guards so only the right screens exist: signed out → Sign in; signed in without a username → Choose username; otherwise the tabs.
- **`src/lib/emailSignIn.ts`** and **`src/features/auth/EmailSignIn.tsx`**: email sign-in. You type your email, Supabase emails a 6-digit one-time code (`signInWithOtp`), you type it in (`verifyOtp`). A new email gets an account automatically, so there's no separate sign-up. The sign-in screen hides the Apple button inside Expo Go (checked with `Constants.executionEnvironment`), because Apple only issues tokens to the real app. Delete account skips the Apple step for email-only accounts (`usesApple` in `deleteAccountFlow.ts` reads `app_metadata.providers`).
- **`src/lib/appleSignIn.ts`**: Sign in with Apple. It makes a random one-time *nonce*, gives Apple its SHA-256 hash (Apple bakes it into the token) and gives Supabase the original, so a stolen token can't be replayed.
- **`src/api/rpc.ts`**: database functions raise errors like `username_taken`; `toApiError` turns them into an `ApiError` with that code, and screens map codes to friendly messages.
- **`src/games/`**: the plug-in system. `registry.ts` has `getGame(key)` and `allGames()`; `poker_cash/results.ts` has `pokerResult` (cash-out minus buy-ins); `flips/results.ts` has `flipsResult`.
- **`src/lib/results.ts`**: `pickResult(byGame, view)` picks Poker, Flips or Combined; `ledgerDifference` checks whether cash-outs add up to buy-ins.
- **`src/lib/money.ts`**: `parseMoney("$1,000.50")` gives 100050 cents (built from the digits as text, so floating point can't round it wrong); `formatMoney(3000, 'USD', {sign: true})` gives "+$30.00".
- **`src/lib/time.ts`**: `formatElapsed` for the live timer; `dateWindow` for "this month/year" in the user's own time zone.
- **`supabase/migrations/`**: `..._schema.sql` (tables), `..._rls.sql` (who can see what), `..._profile_rpc.sql` (`claim_username`), `..._group_rpcs.sql` (create/join/manage groups), `..._session_rpcs.sql` (start, join, buy-ins, cash-outs, flips), `..._presets.sql` (game presets and settings checks), `..._end_session.sql` (ending a session and saving results), `..._stats.sql` (leaderboards and your totals), `..._account.sql` (deleting an account, blocking, reporting), `..._transfer_session.sql` (handing a live session to someone else), `..._join_requests.sql` (join requests and adding members), `..._friends_follows.sql` (friends, follows, people search), `..._profiles.sql` (what each viewer sees on a profile), `..._session_logs.sql` (session names and player logs), `..._feed.sql` (group follows, photos, the Feed), `..._table_grants.sql` (signed-in users may read tables; row-level security picks the rows), `..._game_sessions_cash_outs.sql` (flips as their own session type, `leave_session`, cash-out approval with `approve_cash_out`), `..._buy_in_approval_strict_end.sql` (buy-in approval with `approve_buy_ins`, players locked out of approved numbers, and ending only when everything adds up), `..._delete_feed_views_totals.sql` (`sessions.created_by` and `delete_session` for the maker or group owner, the feed's two views, and `my_totals(from, to)` for the Stats time frames), `..._delete_only_ended.sql` (a session can only be deleted once it has ended: `session_live`), `..._invite_codes.sql` (6-character invite codes replace invite links), `..._personal_logs.sql` (personal logs: `save_personal_log`, the hidden personal group, and `my_totals` marking personal results), `..._everything_public.sql` (no more hiding sessions; profiles and person posts show the group name and everyone's numbers, with other players redacted).

## The database, table by table
Money is always **integer cents** (`bigint`), never decimals, so $0.10 + $0.20 is exactly 30.

| Table | One row means... | Notes |
|---|---|---|
| `profiles` | a user | `id` is the Supabase Auth user id. `username` is `citext` (case-insensitive text), so "Lucas" and "lucas" clash. |
| `groups` | a home game group | `currency`, `session_starters` ('members' or 'admins'), `invite_token` (the 6-character invite code), `is_personal` (the hidden group holding someone's personal logs), `visibility` (private for now). |
| `group_members` | a person in a group | Primary key is (group, user). `role` is owner, admin or member. |
| `group_join_requests` | someone asking to join a group | Created when they enter an invite code. Only the requester and the group's owner/admins can see it. Approving moves them into `group_members`. |
| `game_kinds` | a type of game | Seeded with `poker_cash` and `flips`. This is the plug-in list. |
| `sessions` | one game night | `game_kind` is the main game, `status` is live or ended, `settings` is JSON for game-specific options (e.g. blinds). |
| `session_players` | a person at a session | `cash_out_cents` is their cash-out (what their chips were worth when they left); `cash_out_approved` turns true when the host approves it. `display_name` is copied in so history stays readable if the account is deleted (then `user_id` becomes null). |
| `buy_ins` | one buy-in or rebuy | Append-only: adding a buy-in is a new row, never "update the total". That makes simultaneous edits safe. |
| `flips` | one heads-up side bet | Two players, an amount and a winner. CHECK constraints stop you flipping yourself or naming a winner who wasn't in it. |
| `session_results` | one player's result for one game type in one session | Written when a session ends. Everything that shows results (leaderboards, totals, graphs) reads only this table, which is why adding a game type doesn't touch those features. |
| `game_presets` | a saved game setup for a group, like "Friday 10/20 NLH" | `settings` uses the same JSON shape as `sessions.settings`. Starting a session from a preset copies the settings in, so editing or deleting the preset later never changes past sessions. |
| `friend_requests`, `friendships` | a pending friend request; two people who are friends | A friendship is stored once per pair with the smaller id first (`user_a < user_b`), so checking "are A and B friends?" is a single lookup. |
| `follows` | one person following another | `status` is `pending` (waiting for a private profile to approve) or `active`. |
| `blocks`, `reports` | a block or abuse report | Required by Apple for apps where users see each other's content. |

**Database tricks worth knowing:**
- **Partial unique index** `session_players_one_live_session`: "user_id must be unique, but only among rows where `is_live` is true." That's how the database itself enforces "one live session at a time".
- **Composite foreign keys** like `(player_id, session_id) → session_players(id, session_id)` guarantee a buy-in's player really belongs to that same session.
- **Row-level security (RLS)** is on for every table. A *policy* is a WHERE clause Postgres silently adds to every query. For example, `sessions` has `using (private.is_group_member(group_id))`, so `select * from sessions` only ever returns your own groups' sessions. There are no write policies, so the only way to change data is through database functions.
- **`security definer` functions** (like `claim_username`) run with the function owner's rights instead of the caller's. That lets them write to locked tables, but only after checking the rules themselves. They always set `search_path = ''` so nobody can trick them into using a look-alike table.

## How a feature flows, end to end
Every feature follows the same path, so once you've traced one you can read them all. Take **starting a session from a preset**:

1. **Screen** `src/features/groups/GroupScreen.tsx`: tapping *Start a session* shows an iPhone action sheet listing the group's presets (plus *Custom game*).
2. **API function** `src/api/sessions.ts` → `startSession(groupId, { presetId })` calls the database function `start_session` through `supabase.rpc(...)`.
3. **Database function** `start_session` in `..._presets.sql` checks you're allowed (`private.check_can_start`), copies the preset's game type and settings, inserts the `sessions` row and adds you as the first player.
4. **Errors** come back as short codes (`not_allowed`, `already_in_live_session`); `src/api/rpc.ts` turns them into an `ApiError`, and the screen shows a friendly sentence.
5. **Live updates**: the session screen (`src/features/sessions/useLiveSession.ts`) subscribes to Supabase *Realtime*, which pushes a message whenever a row in `sessions`, `session_players`, `buy_ins` or `flips` changes. The hook then reloads, so everyone's phone stays in sync. RLS still applies, so you only hear about your own groups.

**Game settings are checked twice.** `src/games/poker_cash/settings.ts` (`validatePokerSettings`) explains problems in the form before saving; the database's `private.valid_settings_poker_cash` is the real gatekeeper. `private.check_settings` finds the right checker by name (`valid_settings_<game>`), so a new game type just adds its own function and nothing shared changes.

**Where the live-session pieces live:**
- `src/features/sessions/SessionScreen.tsx`: the timer (counted from the server's `started_at`, so every phone agrees), the player list, and one *panel* per game type.
- `src/games/poker_cash/PokerPanel.tsx`: buy-ins, rebuys and cash-outs. A player's own buy-ins wait for the host's *Approve buy-ins*, and the player can undo one only until it's approved. A player can submit their own cash-out, which frees them to join another session at once (`is_live` goes false); the host then taps *Approve cash-out*, or changes the amount, which counts as approving. Once the host approves a number, only the host can change it (`already_approved`). The host sees *Buy in* and *Cash out* only on their own row; every other player has a ••• menu (approve, add a buy-in, edit the cash-out, undo), outlined in gold when something waits for approval. The cash-out prompt shows how much of the pot is still unaccounted for (`unaccountedFor` in `summary.ts`, which also adds it all up and checks the ledger).
- `src/features/sessions/LogEditor.tsx`: your session note saves itself a second after you stop typing, when you tap away, and when you leave the screen. It (and adding photos) only appears once you've cashed out or left, or the session has ended.
- `src/games/flips/FlipsPanel.tsx`: a flips session's screen: each player's running total, recording flips between two players, and *Leave session* (flips has no cash-out, so leaving is how you free yourself to join another game).
- `src/features/sessions/NewSessionScreen.tsx` (route `/group/<id>/new-session`): choose Poker or Flips, then a preset or "No preset", then start.
- `src/ui/TextField.tsx`: number pads and multi-line boxes get a *Done* bar above the keyboard (iPhone number pads have no return key). Scrolling screens also close the keyboard when you drag down.
- `src/features/presets/`: the presets list and form (`presetForm.ts` turns the text boxes into cents).

**Ending a session** (`end_session` in `..._end_session.sql`): only the person who started it can end it. Each game type gets a say through functions found by name: `private.ready_to_end_<game>` can refuse (poker refuses while anyone hasn't cashed out, while any buy-in or cash-out is waiting for the host's approval, or while the cash-outs don't add up exactly to the buy-ins; there's no "end anyway"), and `private.compute_results_<game>` works out each player's result. `private.recompute_results` wipes and rewrites that session's rows in `session_results`, so it's safe to run again; that's what happens when the owner fixes a number after the session ended. The app's side is the *End session* button in `SessionScreen.tsx`. A session's page only shows that session's own buy-ins, cash-outs and results; leaderboards live on the group page. Step-by-step instructions for a new game type are in `docs/adding-a-game-type.md`.

**Joining a group**: entering an invite code (Groups tab > Join a group) calls `request_to_join`, which ignores case, spaces and dashes and adds a row to `group_join_requests` (or says you're already in). Codes come from `private.new_invite_token()`: 6 random characters from an alphabet without look-alikes (no O/0 or I/1), retried until unused. `private.clean_invite_code` (and `cleanInviteCode` in `src/api/groups.ts` on the app side) upper-cases what was typed and strips everything that isn't a letter or digit, so "ab3-k7q" matches "AB3K7Q". Personal-log groups never accept joins. Owners and admins see the requests on the group page and approve or decline them. The only way in is a code: the app no longer has an *Add people* button. (The database function `add_group_member` is still there, unused, so no database change was needed.) Usernames are matched ignoring upper/lower case. Gotcha worth knowing: inside these functions `search_path` is empty, so the `citext` type's case-insensitive `=` isn't found automatically; the code compares `lower(...)` instead.

**Friends, follows and profiles**: the Account tab (`src/features/people/PeopleScreen.tsx`) searches usernames (`search_users`), shows friend and follow requests, and lists your friends. A profile (`ProfileScreen.tsx`, route `/user/<id>`) asks the database `profile_view` who the person is and what *access* you have: `full` (you or a friend), `follower` (an approved follower, or anyone if the profile is public), or `none`. `profile_sessions` then builds the session list with the redaction already applied, so hidden data never leaves the database: every session is public to anyone with access (there's no hide option, `..._everything_public.sql`): the viewer sees the group's name and everyone's numbers, but other players are renamed "Unknown Player 1, 2..." unless the viewer is in that group or is their friend (`private.other_players`). Each game can add details to a profile line with `private.profile_detail_<game>` (poker adds buy-in and cash-out), keeping shared code game-agnostic. Blocking someone also ends any friendship and follows between you.

**Personal logs** (`..._personal_logs.sql`, `src/features/logs/`): a cash game played outside the app's groups, typed in after the fact. Rather than a new table, each person gets one hidden *personal group* (`groups.is_personal`), and a log is an ended poker session in it with one player. That way Bankroll totals, feed posts, photos and deleting all work unchanged. `save_personal_log` creates or edits one; times are optional, and a log without them has the same start and end (`logTimes.ts`), which the app shows as just the date. Personal groups are left out of the Groups tab and can't be joined. On a new log, photos are picked first and kept on the phone (`pickPhoto` in `src/api/photos.ts`); *Post* saves the log, then uploads them (`uploadPhoto`), since a photo's storage path needs the log's id. The Groups tab's *LIVE* badge comes from `listMyGroups`, which also fetches each group's session statuses.

**The Feed** (`..._feed.sql`, `src/features/feed/`): nobody writes posts by hand; ended sessions *become* posts. The database function `feed(before, limit, view, user)` has two views, picked with the *Sessions / Friends* switch at the top of the Feed tab (`FeedScreen.tsx`; the list itself is `FeedList.tsx`). `'sessions'` gives **group posts** for groups you follow (every player's result, log and photos). `'people'` gives **person posts**: one per player per session, for you, your friends and people you follow, in any group (that person's numbers, log and photos, the group's name, and everyone else's numbers with the same Unknown Player naming as profiles). Passing a `user` narrows it to one person; the Logs tab uses that to show your own posts. Joining a group follows it automatically (a trigger on `group_members` keeps `group_follows` in step). Groups are all private in v1, so `private.can_see_group_posts` also requires membership; when public groups arrive, that one function is what changes.

The host names the session when ending it (the End session prompt won't accept a blank name). Until then, and for older unnamed sessions, the app shows the preset (or group) name (`src/lib/sessionTitle.ts`). Posts and session lists show when a session started and ended (`formatSessionTimes` in `src/lib/time.ts`), in small grey text right beside the session name (the shared `Row` component's `aside`). A group's session list shows "Hosted by …" with the game type (the game's `label`, e.g. Poker or Flips) on the line below. Each player writes their own `session_players.log` once they've cashed out or left. Text boxes (`src/ui/TextField.tsx`) keep their own text while you type instead of being re-set from the screen's state on every key: on the phone that round trip could lose a quickly typed digit ("10" became "1"). Wins and losses are green and red everywhere (`moneyTone` in `src/lib/money.ts` picks the colour; the shared `Row` component takes it as `leftTone` or `rightTone` depending on which side the amount sits). The Stats tab's All / Groups / Personal switch is `filterBySource` in `src/api/stats.ts`, which keeps or drops rows by their `is_personal` flag before totalling.

**Photos** live in a private Storage *bucket* called `session-photos`, at `<session id>/<user id>/<file>`. Storage has its own row rules on `storage.objects`: you can only upload into your own folder for a session you played, at most 2 files; you can only view a photo if `private.can_see_player_post` says you can see that player's post. The app shows photos through short-lived *signed URLs* (`signPhotoUrls` in `src/api/photos.ts`). Long-press a photo to remove it (yours, or any in a session you run) or report it. One gotcha: a storage rule that counts `storage.objects` would trigger its own rules forever, so the count lives in a `security definer` function.

**Handing over a session** (`transfer_session_owner`): if the person running a session cashes out early, they tap *Hand over session* and pick someone still playing; that person can then edit numbers and end it. A group owner or admin can also reassign a session they aren't running (say the starter's phone died). The session screen shows who's running it and nudges an owner who has cashed out.

**Leaderboards and your up/down** (`..._stats.sql`): `group_leaderboard(group, from, to)` returns one row per player per game type, adding up `session_results` for that group's ended sessions in the date range. The app (`src/features/stats/leaderboard.ts`) *pivots* those rows into one row per player and sorts by whichever view is picked: a single game, or Combined. "This month" is worked out on the phone in its own time zone (`dateWindow` in `src/lib/time.ts`), so a session at 11 PM on the 31st still counts in that month. `my_totals()` gives your results per group; Home adds them up **per currency**, because adding dollars to euros would be meaningless. Deleted accounts stay on leaderboards under the name they had.

**Deleting an account** has to happen on the server, because deleting a sign-in account needs the project's secret key, which must never be in the app. The flow: Settings asks you to type DELETE (`src/features/settings/deleteAccountFlow.ts`), Apple asks you to confirm it's you (this gives a fresh one-time code), then the app calls the `delete-account` Edge Function. The function (`supabase/functions/delete-account/`) swaps the code for an Apple token and revokes it (an App Store rule), then calls `anonymize_user`, which unlinks your seats from past sessions (keeping the name so others' history still reads right), hands your groups and live sessions to someone else, and deletes your profile. The function's logic is in `handler.ts` with the real Apple/Supabase calls passed in, a pattern called *dependency injection*, so it can be unit tested without the network.

**Blocking and reporting** (also App Store rules): tap a member on the group page. Blocked people are marked "Blocked" and can't join groups you own; reports go into a table nobody can read from the app.

## How to run things (on your laptop, inside `Documents\BasementBankrolls`)
| Command | What it does |
|---|---|
| `npm test` | App unit tests (Jest). |
| `npm run typecheck` | TypeScript compiler check, no output files. |
| `npm run lint` | Style and common-mistake checks (ESLint). |
| `npx supabase start` | Starts a local Supabase in Docker (needs Docker Desktop). |
| `npm run db:reset` | Rebuilds the local database from the migrations. |
| `npm run test:db` | Runs the pgTAP database tests against the local database. |
| `npm run db:types` | Regenerates the TypeScript types for the database after a migration. |
| `npm run test-players -- help` | Fake test accounts for trying sessions on your own (`docs/test-players.md`). Testing only. |

## Design choices to keep in mind
- **Game types are plug-ins.** Code outside a game's own folder (`src/games/<kind>/`) and its own SQL must never mention a specific game.
- **Thin routes, fat features.** `src/app/` files are one-line re-exports; real code lives in `src/features/`.
- **The rules live in the database.** Permissions and money maths are enforced in Postgres, so a bug in a screen can't break them.
- **Tests first.** Each task writes failing tests, then the code that makes them pass.
