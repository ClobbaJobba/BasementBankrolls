#!/usr/bin/env node
// Test players: fake accounts you control from your laptop, so you can try a session
// with several people on your own. For testing only. This file is never part of the app:
// nothing in src/ imports it, so it is not bundled into the phone app.
//
// Each test player is a real account in your Supabase project, signed in through the
// normal sign-in, so every action goes through the same database rules as a real phone.
//
// Setup and commands: docs/test-players.md. Run with: npm run test-players -- help

import { readFileSync, existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const ROOT = new URL('..', import.meta.url);
const EMAIL_DOMAIN = 'test-players.basementbankrolls.invalid'; // .invalid can never receive mail
const MAX_PLAYERS = 9;

// --- Settings ----------------------------------------------------------------

function readEnvFile(name) {
  const path = new URL(name, ROOT);
  if (!existsSync(path)) return {};
  const values = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) values[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return values;
}

function loadSettings() {
  const env = { ...readEnvFile('.env'), ...readEnvFile('scripts/test-players.env'), ...process.env };
  const url = env.TEST_PLAYERS_SUPABASE_URL || env.EXPO_PUBLIC_SUPABASE_URL;
  const publishableKey = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const secretKey = env.TEST_PLAYERS_SECRET_KEY;
  if (!url || !publishableKey) {
    fail('Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env.');
  }
  if (!secretKey && existsSync(new URL('scripts/test-players.env.txt', ROOT))) {
    fail('Found scripts/test-players.env.txt. Rename it to test-players.env (no .txt at the end).');
  }
  if (!secretKey) {
    fail('Missing TEST_PLAYERS_SECRET_KEY. Copy scripts/test-players.env.example to\n' +
      'scripts/test-players.env and paste your secret key into it (see docs/test-players.md).');
  }
  if (secretKey.startsWith('sb_publishable_')) {
    fail('TEST_PLAYERS_SECRET_KEY is your publishable key. It needs the secret key (sb_secret_...).');
  }
  return { url, publishableKey, secretKey };
}

// --- Helpers -----------------------------------------------------------------

class UsageError extends Error {}

function fail(message) {
  console.error(`\n${message}\n`);
  process.exit(1);
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

export function emailFor(n) {
  return `player${n}@${EMAIL_DOMAIN}`;
}

export function isTestPlayerEmail(email) {
  return typeof email === 'string' && email.endsWith(`@${EMAIL_DOMAIN}`);
}

// "20" or "20.50" or "$20" -> 2000 cents.
export function parseAmount(text) {
  const match = /^\$?(\d+)(?:\.(\d{1,2}))?$/.exec(String(text ?? '').trim());
  if (!match) throw new UsageError(`"${text}" isn't an amount. Use dollars, like 20 or 12.50.`);
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

// "2" -> [2], "all" -> every test player that exists.
export function parsePlayers(text, existing) {
  if (text === 'all') return existing;
  const n = Number(text);
  if (!Number.isInteger(n) || n < 1 || n > MAX_PLAYERS) {
    throw new UsageError(`"${text}" isn't a test player. Use a number from 1 to ${MAX_PLAYERS}, or "all".`);
  }
  if (!existing.includes(n)) throw new UsageError(`Test player ${n} doesn't exist yet. Run: create ${n}`);
  return [n];
}

export function inviteTokenFrom(text) {
  const trimmed = String(text ?? '').trim();
  const match = /join\/([A-Za-z0-9_-]+)/.exec(trimmed);
  if (match) return match[1];
  return /^[A-Za-z0-9_-]+$/.test(trimmed) ? trimmed : null;
}

const money = (cents) => `$${(cents / 100).toFixed(2)}`;

function check({ data, error }, what) {
  if (error) throw new Error(`${what}: ${error.message}${error.details ? ` (${error.details})` : ''}`);
  return data;
}

// --- Accounts ----------------------------------------------------------------

async function listTestPlayers(admin) {
  const found = new Map(); // number -> user
  for (let page = 1; ; page++) {
    const { users } = check(await admin.auth.admin.listUsers({ page, perPage: 1000 }), 'List accounts');
    for (const user of users) {
      const match = /^player(\d+)@/.exec(user.email ?? '');
      if (match && isTestPlayerEmail(user.email)) found.set(Number(match[1]), user);
    }
    if (users.length < 1000) break;
  }
  return found;
}

// Signs a test player in the normal way: a one-time code, which the secret key lets us
// read directly instead of from an inbox. No email is sent.
async function signIn(settings, n) {
  const admin = createClient(settings.url, settings.secretKey, noSession);
  const link = check(await admin.auth.admin.generateLink({ type: 'magiclink', email: emailFor(n) }),
    `Sign in test player ${n}`);
  const client = createClient(settings.url, settings.publishableKey, noSession);
  check(await client.auth.verifyOtp({ email: emailFor(n), token: link.properties.email_otp, type: 'email' }),
    `Sign in test player ${n}`);
  return client;
}

// The player's row in the live session they are in (or cashed out of), newest first.
async function currentSeat(client, n) {
  const { data: { user } } = await client.auth.getUser();
  const rows = check(await client
    .from('session_players')
    .select('id, session_id, is_live, cash_out_cents, cash_out_approved, sessions!inner(status, game_kind, groups(name))')
    .eq('user_id', user.id)
    .eq('sessions.status', 'live')
    .order('created_at', { ascending: false })
    .limit(1), `Find test player ${n}'s session`);
  if (!rows.length) throw new UsageError(`Test player ${n} isn't in a live session. Run: join-session`);
  return rows[0];
}

// --- Commands ----------------------------------------------------------------

async function create(settings, admin, args) {
  const count = args[0] === undefined ? 3 : Number(args[0]);
  if (!Number.isInteger(count) || count < 1 || count > MAX_PLAYERS) {
    throw new UsageError(`How many? Use a number from 1 to ${MAX_PLAYERS}.`);
  }
  const existing = await listTestPlayers(admin);
  for (let n = 1; n <= count; n++) {
    if (!existing.has(n)) {
      check(await admin.auth.admin.createUser({
        email: emailFor(n),
        email_confirm: true,
        user_metadata: { basement_bankrolls_test_player: true },
      }), `Create test player ${n}`);
    }
    const client = await signIn(settings, n);
    check(await client.rpc('claim_username', { p_username: `testplayer${n}`, p_display_name: `Test Player ${n}` }),
      `Set test player ${n}'s username`);
    console.log(`Test Player ${n} is ready (username testplayer${n}).`);
  }
}

async function joinGroup(settings, admin, args) {
  const token = inviteTokenFrom(args[0]);
  if (!token) throw new UsageError('Paste the group\'s invite link, like: join-group https://.../join/abc123');
  const players = [...(await listTestPlayers(admin)).keys()].sort((a, b) => a - b);
  if (!players.length) throw new UsageError('There are no test players yet. Run: create');
  for (const n of players) {
    const client = await signIn(settings, n);
    const [row] = check(await client.rpc('request_to_join', { p_token: token }), `Test player ${n} join`);
    if (row.status === 'member') {
      console.log(`Test Player ${n} is already in ${row.group_name}.`);
    } else {
      console.log(`Test Player ${n} asked to join ${row.group_name}.`);
    }
  }
  console.log('\nApprove their requests in the app (the group\'s join requests), then run: join-session');
}

async function joinSession(settings, admin, args) {
  const players = [...(await listTestPlayers(admin)).keys()].sort((a, b) => a - b);
  if (!players.length) throw new UsageError('There are no test players yet. Run: create');
  const which = args[0] ? parsePlayers(args[0], players) : players;
  for (const n of which) {
    const client = await signIn(settings, n);
    const live = check(await client
      .from('sessions')
      .select('id, game_kind, started_at, groups(name)')
      .eq('status', 'live')
      .order('started_at', { ascending: false }), `Find live sessions for test player ${n}`);
    if (!live.length) {
      console.log(`Test Player ${n}: no live session in their groups. Start one in the app, and check you approved them.`);
      continue;
    }
    const session = live[0];
    check(await client.rpc('join_session', { p_session: session.id }), `Test player ${n} join session`);
    const game = session.game_kind === 'flips' ? 'flips' : 'poker';
    console.log(`Test Player ${n} joined the ${game} session in ${session.groups?.name ?? 'the group'}.`);
  }
}

async function buyIn(settings, admin, args) {
  const players = parsePlayers(args[0], [...(await listTestPlayers(admin)).keys()]);
  const cents = parseAmount(args[1]);
  for (const n of players) {
    const client = await signIn(settings, n);
    const seat = await currentSeat(client, n);
    check(await client.rpc('add_buy_in', { p_player: seat.id, p_amount_cents: cents }), `Test player ${n} buy-in`);
    console.log(`Test Player ${n} bought in for ${money(cents)}. Approve it in the app.`);
  }
}

async function cashOut(settings, admin, args) {
  const players = parsePlayers(args[0], [...(await listTestPlayers(admin)).keys()]);
  const cents = parseAmount(args[1]);
  for (const n of players) {
    const client = await signIn(settings, n);
    const seat = await currentSeat(client, n);
    check(await client.rpc('set_cash_out', { p_player: seat.id, p_amount_cents: cents }), `Test player ${n} cash-out`);
    console.log(`Test Player ${n} cashed out ${money(cents)}. Approve it in the app.`);
  }
}

async function note(settings, admin, args) {
  const players = parsePlayers(args[0], [...(await listTestPlayers(admin)).keys()]);
  const text = args.slice(1).join(' ').trim();
  if (!text) throw new UsageError('Add the note text, like: note 1 "Ran it twice and lost both"');
  for (const n of players) {
    const client = await signIn(settings, n);
    const seat = await currentSeat(client, n);
    check(await client.rpc('set_my_log', { p_session: seat.session_id, p_text: text }), `Test player ${n} note`);
    console.log(`Test Player ${n} saved their note.`);
  }
}

async function leave(settings, admin, args) {
  const players = parsePlayers(args[0], [...(await listTestPlayers(admin)).keys()]);
  for (const n of players) {
    const client = await signIn(settings, n);
    const seat = await currentSeat(client, n);
    check(await client.rpc('leave_session', { p_session: seat.session_id }), `Test player ${n} leave`);
    console.log(`Test Player ${n} left the flips session.`);
  }
}

async function acceptFriends(settings, admin, args) {
  const players = parsePlayers(args[0], [...(await listTestPlayers(admin)).keys()]);
  for (const n of players) {
    const client = await signIn(settings, n);
    const { data: { user } } = await client.auth.getUser();
    const requests = check(await client.from('friend_requests').select('from_id').eq('to_id', user.id),
      `Test player ${n} friend requests`);
    for (const request of requests) {
      check(await client.rpc('respond_friend_request', { p_from: request.from_id, p_accept: true }),
        `Test player ${n} accept friend request`);
    }
    console.log(`Test Player ${n} accepted ${requests.length} friend request${requests.length === 1 ? '' : 's'}.`);
  }
}

async function status(settings, admin) {
  const players = [...(await listTestPlayers(admin)).keys()].sort((a, b) => a - b);
  if (!players.length) {
    console.log('There are no test players. Run: create');
    return;
  }
  for (const n of players) {
    const client = await signIn(settings, n);
    let seat;
    try {
      seat = await currentSeat(client, n);
    } catch (error) {
      if (!(error instanceof UsageError)) throw error;
      console.log(`Test Player ${n}: not in a live session.`);
      continue;
    }
    const buyIns = check(await client.from('buy_ins').select('amount_cents, approved').eq('player_id', seat.id),
      `Test player ${n} buy-ins`);
    const total = buyIns.reduce((sum, b) => sum + b.amount_cents, 0);
    const pending = buyIns.filter((b) => !b.approved).length;
    const parts = [`in ${seat.sessions.groups?.name ?? 'a group'} (${seat.sessions.game_kind === 'flips' ? 'flips' : 'poker'})`];
    if (seat.sessions.game_kind !== 'flips') {
      parts.push(`bought in ${money(total)}${pending ? ` (${pending} waiting for approval)` : ''}`);
      if (seat.cash_out_cents !== null) {
        parts.push(`cashed out ${money(seat.cash_out_cents)}${seat.cash_out_approved ? '' : ' (waiting for approval)'}`);
      }
    } else if (!seat.is_live) {
      parts.push('left');
    }
    console.log(`Test Player ${n}: ${parts.join(', ')}.`);
  }
}

async function remove(settings, admin) {
  const players = await listTestPlayers(admin);
  if (!players.size) {
    console.log('There are no test players to remove.');
    return;
  }
  for (const [n, user] of [...players].sort(([a], [b]) => a - b)) {
    if (!isTestPlayerEmail(user.email)) continue; // never touch a real account
    check(await admin.auth.admin.deleteUser(user.id), `Remove test player ${n}`);
    console.log(`Removed Test Player ${n}.`);
  }
  console.log('\nSessions they played in keep their rows, shown as removed players. Delete test sessions in the app.');
}

const HELP = `Test players: fake accounts for trying sessions on your own. Testing only.

  npm run test-players -- create [how many]          Make test players (default 3, up to ${MAX_PLAYERS})
  npm run test-players -- join-group <invite link>   They ask to join your group (approve in the app)
  npm run test-players -- join-session [player]      They join the newest live session in their groups
  npm run test-players -- buyin <player> <amount>    A buy-in, like: buyin 1 20   or   buyin all 20
  npm run test-players -- cashout <player> <amount>  A cash-out, like: cashout 2 35.50
  npm run test-players -- note <player> <text>       Their note for the session's post
  npm run test-players -- leave <player>             Leave a flips session
  npm run test-players -- accept-friends <player>    Accept your friend requests (for the Friends feed)
  npm run test-players -- status                     What each test player is doing
  npm run test-players -- remove                     Delete every test player account

<player> is a number (1, 2, 3...) or "all". Amounts are in dollars.`;

const COMMANDS = {
  create, 'join-group': joinGroup, 'join-session': joinSession, buyin: buyIn, cashout: cashOut,
  note, leave, 'accept-friends': acceptFriends, status, remove,
};

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === 'help' || !COMMANDS[command]) {
    console.log(HELP);
    if (command && command !== 'help') process.exit(1);
    return;
  }
  const settings = loadSettings();
  const admin = createClient(settings.url, settings.secretKey, noSession);
  try {
    await COMMANDS[command](settings, admin, args);
  } catch (error) {
    fail(error.message);
  }
}

if (process.argv[1]?.endsWith('test-players.mjs')) {
  await main();
}
