-- Task 2: database schema tests (pgTAP). Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(23);

-- Every v1 table exists.
select has_table('public', 'profiles', 'profiles table exists');
select has_table('public', 'groups', 'groups table exists');
select has_table('public', 'group_members', 'group_members table exists');
select has_table('public', 'game_kinds', 'game_kinds table exists');
select has_table('public', 'sessions', 'sessions table exists');
select has_table('public', 'session_players', 'session_players table exists');
select has_table('public', 'session_results', 'session_results table exists');
select has_table('public', 'buy_ins', 'buy_ins table exists');
select has_table('public', 'flips', 'flips table exists');
select has_table('public', 'blocks', 'blocks table exists');
select has_table('public', 'reports', 'reports table exists');
select has_table('public', 'friendships', 'friendships moved into v1 (2026-12-13)');

-- Row-level security is switched on for every table in the public schema.
select is(
  (select count(*)::int from pg_tables where schemaname = 'public' and not rowsecurity),
  0, 'row-level security is on for every public table'
);

-- The two v1 game types are registered.
select results_eq(
  $$ select key, label, is_side_game from public.game_kinds order by key $$,
  $$ values ('flips'::text, 'Flips'::text, false), ('poker_cash', 'Poker', false) $$,
  'game_kinds has poker_cash and flips, each its own kind of session'
);

-- Test users (auth.users is managed by Supabase Auth; we insert directly for tests).
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');

insert into public.profiles (id, username, display_name)
values ('00000000-0000-0000-0000-00000000000a', 'Lucas', 'Lucas');

-- Usernames are unique ignoring upper/lower case.
select throws_ok(
  $$ insert into public.profiles (id, username, display_name)
     values ('00000000-0000-0000-0000-00000000000b', 'lucas', 'Other') $$,
  '23505', null,
  'usernames are unique regardless of case'
);

insert into public.profiles (id, username, display_name)
values ('00000000-0000-0000-0000-00000000000b', 'sam', 'Sam');

-- New profiles and groups are private; new groups use USD and let any member start sessions.
select is(
  (select visibility from public.profiles where username = 'sam'),
  'private', 'new profiles are private'
);

insert into public.groups (id, name, owner_id, invite_token)
values ('10000000-0000-0000-0000-000000000001', 'Friday Night', '00000000-0000-0000-0000-00000000000a', 'tok1');

select results_eq(
  $$ select currency::text, session_starters, visibility from public.groups where name = 'Friday Night' $$,
  $$ values ('USD'::text, 'members'::text, 'private'::text) $$,
  'new groups default to USD, members can start sessions, private'
);

-- Two live sessions in the same group.
insert into public.sessions (id, group_id, owner_id) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a');

select is(
  (select game_kind from public.sessions where id = '20000000-0000-0000-0000-000000000001'),
  'poker_cash', 'sessions default to poker'
);

insert into public.session_players (id, session_id, user_id, display_name) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Lucas'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Sam');

-- A player can only be live in one session at a time.
select throws_ok(
  $$ insert into public.session_players (session_id, user_id, display_name)
     values ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Lucas') $$,
  '23505', null,
  'a user cannot be live in two sessions at once'
);

-- Buy-ins must be positive whole cents.
select throws_ok(
  $$ insert into public.buy_ins (session_id, player_id, amount_cents, entered_by)
     values ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 0,
             '00000000-0000-0000-0000-00000000000a') $$,
  '23514', null,
  'a buy-in of 0 is rejected'
);

-- A flip needs two different players, and the winner must be one of them.
select throws_ok(
  $$ insert into public.flips (session_id, player_a_id, player_b_id, amount_cents, winner_id)
     values ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
             '30000000-0000-0000-0000-000000000001', 1000, '30000000-0000-0000-0000-000000000001') $$,
  '23514', null,
  'a flip against yourself is rejected'
);

select throws_ok(
  $$ insert into public.flips (session_id, player_a_id, player_b_id, amount_cents, winner_id)
     values ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
             '30000000-0000-0000-0000-000000000002', 1000, '30000000-0000-0000-0000-000000000003') $$,
  '23514', null,
  'a flip winner must be one of the two players'
);

-- Results: one row per player per game type.
insert into public.session_results (session_id, player_id, game_kind, result_cents)
values ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', 1000);

select throws_ok(
  $$ insert into public.session_results (session_id, player_id, game_kind, result_cents)
     values ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', 500) $$,
  '23505', null,
  'only one result per player per game type'
);

select * from finish();
rollback;
