-- Group graphs: group_bankroll_series. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(8);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'd@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave');
insert into public.groups (id, name, owner_id, invite_token, currency) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1', 'USD'),
  ('10000000-0000-0000-0000-000000000002', 'Other', '00000000-0000-0000-0000-00000000000a', 't2', 'USD');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'owner');

-- s1 and s2 in Friday (s2 has a deleted player), s3 live, s4 in another group.
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-01 20:00Z', '2026-12-02 01:00Z'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-05 20:00Z', '2026-12-06 01:00Z'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'live', '2026-12-10 20:00Z', null),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-03 20:00Z', '2026-12-04 01:00Z');
insert into public.session_players (id, session_id, user_id, display_name, is_live) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Bob', false),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000002', null, 'Old Carl', false),
  ('30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Alice', true),
  ('30000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000a', 'Alice', false);
insert into public.session_results (session_id, player_id, game_kind, result_cents) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', 1000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'flips', -300),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'poker_cash', -700),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000003', 'poker_cash', 500),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000004', 'poker_cash', -500),
  ('20000000-0000-0000-0000-000000000003', '30000000-0000-0000-0000-000000000005', 'poker_cash', 99999),
  ('20000000-0000-0000-0000-000000000004', '30000000-0000-0000-0000-000000000006', 'poker_cash', 700);

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.group_bankroll_series('10000000-0000-0000-0000-000000000001')), 4,
  'one row per player per finished session, only in that group');
select is((select result_cents from public.group_bankroll_series('10000000-0000-0000-0000-000000000001')
            where is_me and session_id = '20000000-0000-0000-0000-000000000001'), 700::bigint, 'games in a session are added together');
select is((select display_name from public.group_bankroll_series('10000000-0000-0000-0000-000000000001')
            where user_id = '00000000-0000-0000-0000-00000000000b'), 'Bob', 'other players come with their names');
select is((select person_key from public.group_bankroll_series('10000000-0000-0000-0000-000000000001')
            where user_id is null), 'deleted:Old Carl', 'deleted accounts keep their history by name');
select is((select count(*)::int from public.group_bankroll_series('10000000-0000-0000-0000-000000000001', '2026-12-03 00:00Z')), 2,
  'the time frame works');
select is((select array_agg(distinct session_id::text) from public.group_bankroll_series('10000000-0000-0000-0000-000000000001')),
  array['20000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002'], 'live sessions are left out');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ select * from public.group_bankroll_series('10000000-0000-0000-0000-000000000001') $$,
  'not_member', 'people outside the group are refused');

select set_config('role', 'anon', true);
select throws_ok($$ select * from public.group_bankroll_series('10000000-0000-0000-0000-000000000001') $$, '42501', null,
  'signed-out users cannot call it');

select * from finish();
rollback;
