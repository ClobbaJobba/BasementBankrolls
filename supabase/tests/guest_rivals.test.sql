-- Rivalries with guests: guest_rivals, guest_rivalry_sessions and guest_sessions. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

-- Alice (a) and Bob (b) are in Friday, which has the guest Dave. Old is a group Alice isn't
-- in, with the guest Gus. Euro is Alice's other group, with the guest Eve.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'cara', 'Cara');
insert into public.groups (id, name, owner_id, invite_token, currency) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1', 'USD'),
  ('10000000-0000-0000-0000-000000000002', 'Old', '00000000-0000-0000-0000-00000000000c', 't2', 'USD'),
  ('10000000-0000-0000-0000-000000000003', 'Euro', '00000000-0000-0000-0000-00000000000a', 't3', 'EUR');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000c', 'owner'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'owner');
insert into public.group_guests (id, group_id, display_name) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Dave'),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'Gus'),
  ('40000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'Eve');

-- s1: Alice +10, Dave -10.   Alice ahead.
-- s2: Alice -5, Dave +5.     Dave ahead.
-- s3: Bob and Dave only.     Not shared with Alice, but on Dave's page.
-- s4: live, Alice and Dave.  Left out.
-- s5: Old, Cara and Gus.     Alice can't see Gus.
-- s6: Euro, Alice +3, Eve -3.
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at, name) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-01 20:00Z', '2026-12-02 01:00Z', 'Big night'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-05 20:00Z', '2026-12-06 01:00Z', null),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'ended', '2026-12-07 20:00Z', '2026-12-08 01:00Z', null),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'live', '2026-12-10 20:00Z', null, null),
  ('20000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000c', 'ended', '2026-12-03 20:00Z', '2026-12-04 01:00Z', null),
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-08 20:00Z', '2026-12-09 01:00Z', null);
insert into public.session_players (id, session_id, user_id, guest_id, display_name, is_live) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', null, 'Alice', false),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', null, '40000000-0000-0000-0000-000000000001', 'Dave', false),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', null, 'Alice', false),
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000002', null, '40000000-0000-0000-0000-000000000001', 'Dave', false),
  ('30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000b', null, 'Bob', false),
  ('30000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000003', null, '40000000-0000-0000-0000-000000000001', 'Dave', false),
  ('30000000-0000-0000-0000-000000000007', '20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', null, 'Alice', true),
  ('30000000-0000-0000-0000-000000000008', '20000000-0000-0000-0000-000000000004', null, '40000000-0000-0000-0000-000000000001', 'Dave', true),
  ('30000000-0000-0000-0000-000000000009', '20000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000c', null, 'Cara', false),
  ('30000000-0000-0000-0000-000000000010', '20000000-0000-0000-0000-000000000005', null, '40000000-0000-0000-0000-000000000002', 'Gus', false),
  ('30000000-0000-0000-0000-000000000011', '20000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000a', null, 'Alice', false),
  ('30000000-0000-0000-0000-000000000012', '20000000-0000-0000-0000-000000000006', null, '40000000-0000-0000-0000-000000000003', 'Eve', false);
insert into public.session_results (session_id, player_id, game_kind, result_cents) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', 1000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'poker_cash', -1000),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000003', 'poker_cash', -500),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000004', 'poker_cash', 500),
  ('20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000005', 'poker_cash', -200),
  ('20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000006', 'poker_cash', 200),
  ('20000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000007', 'poker_cash', 99999),
  ('20000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000009', 'poker_cash', 100),
  ('20000000-0000-0000-0000-000000000005', '30000000-0000-0000-0000-000000000010', 'poker_cash', -100),
  ('20000000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000011', 'poker_cash', 300),
  ('20000000-0000-0000-0000-000000000006', '30000000-0000-0000-0000-000000000012', 'poker_cash', -300);

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');

select is((select array_agg(display_name || ':' || currency order by display_name) from public.guest_rivals()),
  array['Dave:USD', 'Eve:EUR'], 'guests you played with in your groups, by currency; not guests of other groups');
select is((select array[sessions, wins, losses, ties] from public.guest_rivals() where display_name = 'Dave'), array[2, 1, 1, 0],
  'only finished sessions you both played; one ahead, one behind');
select is((select array[my_net_cents, their_net_cents] from public.guest_rivals() where display_name = 'Dave'), array[500::bigint, -500::bigint],
  'both nets in shared sessions');
select is((select array[best_margin_cents, worst_margin_cents] from public.guest_rivals() where display_name = 'Dave'), array[2000::bigint, -1000::bigint],
  'best and worst nights');
select is((select sessions from public.guest_rivals('2026-12-03 00:00Z') where display_name = 'Dave'), 1, 'the time frame works');

select is((select array_agg(session_id::text order by ended_at) from public.guest_rivalry_sessions('40000000-0000-0000-0000-000000000001')),
  array['20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002'], 'the shared sessions, oldest first');
select is((select array_agg(title order by ended_at) from public.guest_rivalry_sessions('40000000-0000-0000-0000-000000000001')),
  array['Big night', 'Friday'], 'titles fall back to the group name');
select throws_ok($$ select * from public.guest_rivalry_sessions('40000000-0000-0000-0000-000000000002') $$,
  'invalid_user', 'no rivalry with a guest of a group you are not in');

select is((select array_agg(session_id::text) from public.guest_sessions('40000000-0000-0000-0000-000000000001')),
  array['20000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001'],
  'a guest''s finished sessions, newest first, including ones you did not play');
select is((select result_cents from public.guest_sessions('40000000-0000-0000-0000-000000000001')
            where session_id = '20000000-0000-0000-0000-000000000003'), 200::bigint, 'with their result');
select throws_ok($$ select * from public.guest_sessions('40000000-0000-0000-0000-000000000002') $$,
  'invalid_user', 'not for a guest of a group you are not in');

select set_config('role', 'anon', true);
select throws_ok($$ select * from public.guest_rivals() $$, '42501', null, 'signed-out users cannot call it');

select * from finish();
rollback;
