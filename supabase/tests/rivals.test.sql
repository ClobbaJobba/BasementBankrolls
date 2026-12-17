-- Rivals: rivals and rivalry_sessions. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(18);

-- Alice (a) plays with Bob (b) in Friday. Cara (c) is in Friday too but blocked Alice.
-- Dave (d) played with Alice in Old, a group Alice has since left. Ed (e) is deleted.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'd@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'e@test.local');
insert into public.profiles (id, username, display_name, deleted_at) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice', null),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob', null),
  ('00000000-0000-0000-0000-00000000000c', 'cara', 'Cara', null),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave', null),
  ('00000000-0000-0000-0000-00000000000e', 'ed', 'Ed', now());
insert into public.groups (id, name, owner_id, invite_token, currency) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1', 'USD'),
  ('10000000-0000-0000-0000-000000000002', 'Old', '00000000-0000-0000-0000-00000000000d', 't2', 'USD'),
  ('10000000-0000-0000-0000-000000000003', 'Euro', '00000000-0000-0000-0000-00000000000a', 't3', 'EUR');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000d', 'owner'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000b', 'member');
insert into public.blocks (blocker_id, blocked_id) values
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a');

-- s1: Alice +10 (poker) -3 (flips), Bob -7, Cara 0, Ed 0.  Alice ahead overall.
-- s2: Alice -5, Bob +5.                                      Bob ahead.
-- s3: Alice +2, Bob +2.                                      Tie.
-- s4: live, Alice and Bob.                                   Left out.
-- s5: Old group (Alice left), Alice and Dave.                Left out.
-- s6: Euro, Alice +4, Bob -4.                                Kept apart by currency.
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at, name) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-01 20:00Z', '2026-12-02 01:00Z', 'Big night'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-05 20:00Z', '2026-12-06 01:00Z', null),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-08 20:00Z', '2026-12-09 01:00Z', null),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'live', '2026-12-10 20:00Z', null, null),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000d', 'ended', '2026-12-03 20:00Z', '2026-12-04 01:00Z', null),
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-07 20:00Z', '2026-12-08 01:00Z', null);
insert into public.session_players (id, session_id, user_id, display_name, is_live) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Bob', false),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'Cara', false),
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000e', 'Ed', false),
  ('30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('30000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'Bob', false),
  ('30000000-0000-0000-0000-000000000007', '20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('30000000-0000-0000-0000-000000000008', '20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000b', 'Bob', false),
  ('30000000-0000-0000-0000-000000000009', '20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 'Alice', true),
  ('30000000-0000-0000-0000-000000000010', '20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000b', 'Bob', true),
  ('30000000-0000-0000-0000-000000000011', '20000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('30000000-0000-0000-0000-000000000012', '20000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000d', 'Dave', false),
  ('30000000-0000-0000-0000-000000000013', '20000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('30000000-0000-0000-0000-000000000014', '20000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000b', 'Bob', false);
insert into public.session_results (session_id, player_id, game_kind, result_cents) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', 1000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'flips', -300),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'poker_cash', -700),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003', 'poker_cash', 0),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000004', 'poker_cash', 0),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000005', 'poker_cash', -500),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000006', 'poker_cash', 500),
  ('20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000007', 'poker_cash', 200),
  ('20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000008', 'poker_cash', 200),
  ('20000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000009', 'poker_cash', 99999),
  ('20000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000011', 'poker_cash', 100),
  ('20000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000012', 'poker_cash', -100),
  ('20000000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000013', 'poker_cash', 400),
  ('20000000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000014', 'poker_cash', -400);

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');

select is((select array_agg(username || ':' || currency order by username, currency) from public.rivals()),
  array['bob:EUR', 'bob:USD'],
  'only Bob: blocked, deleted and left-group players are hidden, and currencies are kept apart');
select is((select sessions from public.rivals() where currency = 'USD'), 3, 'live sessions are left out');
select is((select array[wins, losses, ties] from public.rivals() where currency = 'USD'), array[1, 1, 1],
  'record: one ahead, one behind, one tie to the cent');
select is((select my_net_cents from public.rivals() where currency = 'USD'), 400::bigint,
  'your net in shared sessions, games added together');
select is((select their_net_cents from public.rivals() where currency = 'USD'), 0::bigint, 'their net in shared sessions');
select is((select best_margin_cents from public.rivals() where currency = 'USD'), 1400::bigint, 'best night: furthest ahead');
select is((select worst_margin_cents from public.rivals() where currency = 'USD'), -1000::bigint, 'worst night: furthest behind');
select is((select last_played_at from public.rivals() where currency = 'USD'), '2026-12-09 01:00Z'::timestamptz, 'when you last played');
select is((select display_name from public.rivals() where currency = 'USD'), 'Bob', 'comes with their name');

select is((select sessions from public.rivals('2026-12-05 00:00Z')
            where currency = 'USD'), 2, 'the time frame works');
select is((select my_net_cents from public.rivals(null, null, 'flips')), null::bigint,
  'with a game type, only sessions where you both played it count');
select is((select my_net_cents from public.rivals(null, null, 'poker_cash') where currency = 'USD'), 700::bigint,
  'with a game type, only that game''s results count');

select is((select array_agg(session_id::text order by ended_at) from public.rivalry_sessions('00000000-0000-0000-0000-00000000000b')
            where currency = 'USD'),
  array['20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003'],
  'rivalry_sessions lists the shared finished sessions, oldest first');
select is((select array[my_result_cents, their_result_cents] from public.rivalry_sessions('00000000-0000-0000-0000-00000000000b')
            where session_id = '20000000-0000-0000-0000-000000000001'), array[700::bigint, -700::bigint], 'both results');
select is((select array_agg(title order by ended_at) from public.rivalry_sessions('00000000-0000-0000-0000-00000000000b')
            where currency = 'USD'), array['Big night', 'Friday', 'Friday'], 'titles fall back to the group name');

select throws_ok($$ select * from public.rivalry_sessions('00000000-0000-0000-0000-00000000000c') $$,
  'invalid_user', 'a block either way hides the person');
select throws_ok($$ select * from public.rivalry_sessions('00000000-0000-0000-0000-00000000000a') $$,
  'invalid_user', 'you have no rivalry with yourself');

select set_config('role', 'anon', true);
select throws_ok($$ select * from public.rivals() $$, '42501', null, 'signed-out users cannot call it');

select * from finish();
rollback;
