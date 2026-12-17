-- Bankroll graphs: bankroll_series. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(14);

-- Alice is friends with Bob. Carl is a stranger who follows Alice. Eve is a friend Alice blocked.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'e@test.local'),
  ('00000000-0000-0000-0000-000000000011', 'f1@test.local'),
  ('00000000-0000-0000-0000-000000000012', 'f2@test.local'),
  ('00000000-0000-0000-0000-000000000013', 'f3@test.local'),
  ('00000000-0000-0000-0000-000000000014', 'f4@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carl', 'Carl'),
  ('00000000-0000-0000-0000-00000000000e', 'eve', 'Eve'),
  ('00000000-0000-0000-0000-000000000011', 'f1', 'F1'),
  ('00000000-0000-0000-0000-000000000012', 'f2', 'F2'),
  ('00000000-0000-0000-0000-000000000013', 'f3', 'F3'),
  ('00000000-0000-0000-0000-000000000014', 'f4', 'F4');
insert into public.friendships (user_a, user_b) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000e'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000011'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000012'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000013'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000014');
-- Six more friends, for the 10-friend limit.
insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'x' || n || '@test.local' from generate_series(1, 6) n;
insert into public.profiles (id, username, display_name)
  select ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid, 'x' || n, 'X' || n from generate_series(1, 6) n;
insert into public.friendships (user_a, user_b)
  select '00000000-0000-0000-0000-00000000000a', ('00000000-0000-0000-0000-0000000001' || lpad(n::text, 2, '0'))::uuid from generate_series(1, 6) n;
insert into public.follows (follower_id, followee_id, status) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c', 'active');
insert into public.blocks (blocker_id, blocked_id) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000e');

insert into public.groups (id, name, owner_id, invite_token, currency, is_personal) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1', 'USD', false),
  ('10000000-0000-0000-0000-000000000002', 'Personal', '00000000-0000-0000-0000-00000000000a', 't2', 'USD', true),
  ('10000000-0000-0000-0000-000000000003', 'Carl''s game', '00000000-0000-0000-0000-00000000000c', 't3', 'USD', false);

-- s1 Friday Dec 1 (Alice, Bob), s2 Alice personal Dec 5, s3 live, s4 Carl's game Dec 3.
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-01 20:00Z', '2026-12-02 01:00Z'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-05 20:00Z', '2026-12-06 01:00Z'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'live', '2026-12-10 20:00Z', null),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000c', 'ended', '2026-12-03 20:00Z', '2026-12-04 01:00Z');
insert into public.session_players (id, session_id, user_id, display_name, is_live) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Bob', false),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Alice', true),
  ('30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000c', 'Carl', false);
insert into public.session_results (session_id, player_id, game_kind, result_cents) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', 1000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'flips', -300),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'poker_cash', -700),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000003', 'poker_cash', 400),
  ('20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000004', 'poker_cash', 99999),
  ('20000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000005', 'poker_cash', 2500);

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');

-- Just you: one row per finished session, games added together, oldest first.
select is((select count(*)::int from public.bankroll_series()), 2, 'your two finished sessions, not the live one');
select is((select result_cents from public.bankroll_series() where session_id = '20000000-0000-0000-0000-000000000001'),
  700::bigint, 'poker and flips in one session are added together');
select is((select array_agg(session_id::text) from public.bankroll_series()),
  array['20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002'], 'oldest first');
select ok((select bool_and(is_me) from public.bankroll_series()), 'your rows are marked as yours');
select is((select is_personal from public.bankroll_series() where session_id = '20000000-0000-0000-0000-000000000002'),
  true, 'personal logs are marked personal');

-- The time frame.
select is((select count(*)::int from public.bankroll_series('{}', '2026-12-03 00:00Z')), 1, 'from drops earlier sessions');
select is((select count(*)::int from public.bankroll_series('{}', null, '2026-12-03 00:00Z')), 1, 'to drops later sessions');

-- A friend.
select is((select result_cents from public.bankroll_series(array['00000000-0000-0000-0000-00000000000b']::uuid[])
            where user_id = '00000000-0000-0000-0000-00000000000b'), -700::bigint, 'a friend''s results come back');
select is((select display_name from public.bankroll_series(array['00000000-0000-0000-0000-00000000000b']::uuid[])
            where not is_me), 'Bob', 'with their name');

-- Not friends, blocked, or too many.
select throws_ok($$ select * from public.bankroll_series(array['00000000-0000-0000-0000-00000000000c']::uuid[]) $$,
  'not_friends', 'someone you only follow is refused');
select throws_ok($$ select * from public.bankroll_series(array['00000000-0000-0000-0000-00000000000e']::uuid[]) $$,
  'not_friends', 'a friend you blocked is refused');
-- Up to 10 friends at once (Lucas, 2026-12-17): Bob, F1-F4 and 6 more make 11.
select throws_ok($$ select * from public.bankroll_series(array(
    select id from public.profiles where id <> '00000000-0000-0000-0000-00000000000a' and username <> 'carl' and username <> 'eve'
     order by username limit 11)) $$,
  'too_many_people', 'at most 10 friends at once');
select lives_ok($$ select * from public.bankroll_series(array(
    select id from public.profiles where id <> '00000000-0000-0000-0000-00000000000a' and username <> 'carl' and username <> 'eve'
     order by username limit 10)) $$, '10 friends is fine');

-- Signed out: nothing.
select set_config('role', 'anon', true);
select throws_ok($$ select * from public.bankroll_series() $$, '42501', null, 'signed-out users cannot call it');

select * from finish();
rollback;
