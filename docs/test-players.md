# Test players (testing only)

Test players are fake accounts you control from your laptop. They let you try a session with
several people when you only have one phone. They are for testing and bug fixing only:

- The tool is one file, `scripts/test-players.mjs`. Nothing in the app imports it, so it never
  ships in the phone app.
- Each test player signs in the normal way and goes through the same database rules as a real
  phone. If something works for a test player, it works for a real person.
- `remove` deletes every test player account in one go.

## One-time setup

1. Open Supabase dashboard > Project Settings > API Keys and copy a **secret** key
   (it starts with `sb_secret_`). Create one there if you don't have one.
2. In `Documents\BasementBankrolls\scripts`, copy `test-players.env.example` to
   `test-players.env` and paste the key after `TEST_PLAYERS_SECRET_KEY=`. If you use Notepad,
   choose "All files" when saving so it isn't saved as `test-players.env.txt`.
3. Run the commands below in **Command Prompt**, not PowerShell (PowerShell can block `npm`).

The secret key can do anything to your database, so:

- Only put it in `scripts/test-players.env`. Git ignores that file, so it's never committed.
- Never paste it in a chat or in `.env` (the app's file).
- When you're done testing for a while, you can delete the key in the dashboard and make a new one later.

The tool also reads your Supabase URL and publishable key from the app's `.env`.

## Trying a poker session with two test players

Run these in `Documents\BasementBankrolls`:

```
npm run test-players -- create 2
npm run test-players -- join-group <your group's invite link>
```

On your phone, approve the two join requests in the group. Then start a poker session and run:

```
npm run test-players -- join-session
npm run test-players -- buyin all 20
```

On your phone, approve their buy-ins. Then cash them out:

```
npm run test-players -- cashout 1 35
npm run test-players -- cashout 2 5
```

Approve the cash-outs on your phone, enter your own, and end the session.

## All commands

| Command | What it does |
|---|---|
| `create [how many]` | Makes test players (default 3, up to 9), named Test Player 1, 2, ... with usernames `testplayer1`, ... |
| `join-group <invite link>` | Each test player asks to join. You approve them in the app. |
| `join-session [player]` | They join the newest live session in their groups. |
| `buyin <player> <amount>` | A buy-in in dollars, like `buyin 1 20` or `buyin all 20`. |
| `cashout <player> <amount>` | A cash-out, like `cashout 2 35.50`. |
| `note <player> <text>` | Their note for the session's post. |
| `leave <player>` | Leaves a flips session. |
| `accept-friends <player>` | Accepts friend requests you sent them, so they show in your Friends feed. |
| `status` | What each test player is doing now. |
| `remove` | Deletes every test player account. |

`<player>` is a number (1, 2, 3, ...) or `all`.

## Cleaning up

`npm run test-players -- remove` deletes the accounts. Sessions they played in stay, with their
rows shown as removed players, the same as when a real person deletes their account. Delete test
sessions in the app with Delete session.

Test players can be found in Search while they exist, by their `testplayer` usernames.
