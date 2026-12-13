# Adding a game type

Game types are plug-ins. Poker (`poker_cash`) and Flips (`flips`) are the first two; this is the checklist for adding another, say Blackjack (`blackjack`). Nothing outside the new game's own folder and its own SQL should need to change. If you find yourself editing shared code to mention the new game, stop and add a hook instead.

## 1. Database (one new migration)

Create `supabase/migrations/<timestamp>_blackjack.sql` with:

1. **Register it:**
   ```sql
   insert into public.game_kinds (key, label, is_side_game) values ('blackjack', 'Blackjack', false);
   ```
   Use `is_side_game = false`: every session plays exactly one game (Poker and Flips are separate kinds of session). `true` is kept for a possible future game that runs alongside another; none do today.
2. **Its own tables**, with RLS on and a members-can-read policy using `private.is_session_member(session_id)`. Use composite foreign keys `(player_id, session_id) → session_players (id, session_id)` so rows can't point at a player from a different session.
3. **Its own write functions** (`security definer`, `set search_path = ''`). Call `private.player_session(...)`, `private.check_can_edit_player(...)` before writing and `private.after_session_edit(v_session)` after, so results recompute if the owner edits an ended session.
4. **The plug-in functions**, found by name:

   | Function | Required? | What it does |
   |---|---|---|
   | `private.compute_results_blackjack(uuid) returns table (player_id uuid, result_cents bigint)` | Yes | Each player's profit or loss for the session, in cents. |
   | `private.ready_to_end_blackjack(uuid, boolean) returns void` | No | Raise an error code if the session can't end yet. The boolean is "the owner confirmed a mismatch". |
   | `private.valid_settings_blackjack(jsonb) returns boolean` | No | Checks session/preset settings. Without it, only `{}` is accepted. |

   Revoke them from `public` like the existing ones.
5. Add any new tables to the `supabase_realtime` publication so phones update live.
6. Write `supabase/tests/blackjack.test.sql` (pgTAP), then `npm run db:reset && npm run test:db`.
7. `npm run db:types` to regenerate `src/api/database.types.ts`.

## 2. App (one new folder)

Create `src/games/blackjack/`:

- `api.ts`: load and write functions (`supabase.rpc(...)`); add its error codes with `addKnownErrors`.
- `results.ts` (+ tests): the same maths as `compute_results_blackjack`, for live previews.
- `BlackjackPanel.tsx`: its part of the session screen. It receives a `SessionView` (players, `gameData.blackjack`, currency, who you are, `refresh`).
- `index.ts`: the `GameModule`:
  ```ts
  export const blackjackGame: GameModule = {
    key: 'blackjack', label: 'Blackjack', isSideGame: false,
    load: loadHands, realtimeTables: ['blackjack_hands'], Panel: BlackjackPanel, preview: ...,
  };
  ```
- Optional `settings.ts` if it has settings, mirroring `valid_settings_blackjack`.

### A game that's logged, not played live

Flips is the example. In the SQL, set `live_sessions = false` on its `game_kinds` row (starting one or saving a preset then fails with `log_only`) and write its own `save_<game>` function that creates an ended session with its players and calls `private.recompute_results`. In the plug-in, set `liveSessions: false` and give it a `logEntry` (`buttonTitle`, `screenTitle` and the `Form`). The group page shows the button, and the form opens at `/group/<id>/log/<game>` (with `?session=<id>` when editing). Its `Panel` is the read-only page for one entry. Optionally add `private.profile_detail_<game>` and a `detailLine` for the one-line summary on posts and profiles.

Then register it in `src/games/registry.ts` (the one shared line that names games: the list of plug-ins).

## 3. What you get for free

Leaderboards, totals, graphs and the session results card all read `session_results` by `game_kind`, so the new game shows up there with its own toggle and in "Combined" automatically.
