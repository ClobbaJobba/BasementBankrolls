-- Task 9: leaderboards and totals. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(13);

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
  ('10000000-0000-0000-0000-000000000002', 'Toronto', '00000000-0000-0000-0000-00000000000a', 't2', 'CAD');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'owner');

-- Sessions: s1 (Dec 1, ended), s2 (Nov 1, ended), s3 (live), s4 (Toronto, ended).
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-01 20:00Z', '2026-12-02 01:00Z'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-11-01 20:00Z', '2026-11-02 01:00Z'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'live', '2026-12-10 20:00Z', null),
  ('20000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-05 20:00Z', '2026-12-06 01:00Z');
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
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'poker_cash', -1000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'flips', 300),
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

-- All time in Friday: Alice poker 1000 + 500 (the live session's 99999 is ignored).
select is((select result_cents from public.group_leaderboard('10000000-0000-0000-0000-000000000001')
            where display_name = 'Alice' and game_kind = 'poker_cash'), 1500::bigint, 'all-time poker adds ended sessions only');
select is((select sessions_played from public.group_leaderboard('10000000-0000-0000-0000-000000000001')
            where display_name = 'Alice' and game_kind = 'poker_cash'), 2, 'the live session does not count as played');
select is((select result_cents from public.group_leaderboard('10000000-0000-0000-0000-000000000001')
            where display_name = 'Bob' and game_kind = 'flips'), 300::bigint, 'flips are a separate row');
select is((select sessions_played from public.group_leaderboard('10000000-0000-0000-0000-000000000001')
            where display_name = 'Bob' and game_kind = 'flips'), 1, 'sessions played counts sessions, not games');
-- A deleted account keeps its history under the saved name.
select is((select result_cents from public.group_leaderboard('10000000-0000-0000-0000-000000000001')
            where display_name = 'Old Carl'), -500::bigint, 'deleted players stay on the board by name');
select is((select user_id from public.group_leaderboard('10000000-0000-0000-0000-000000000001')
            where display_name = 'Old Carl'), null, 'deleted players have no user id');

-- From Dec 1: November's session drops out.
select is((select result_cents from public.group_leaderboard('10000000-0000-0000-0000-000000000001', '2026-12-01 00:00Z')
            where display_name = 'Alice' and game_kind = 'poker_cash'), 1000::bigint, 'the date window excludes earlier sessions');
select is((select count(*)::int from public.group_leaderboard('10000000-0000-0000-0000-000000000001', '2026-12-01 00:00Z')
            where display_name = 'Old Carl'), 0, 'players only in earlier sessions drop out');
select is((select count(*)::int from public.group_leaderboard('10000000-0000-0000-0000-000000000001', null, '2026-11-15 00:00Z')), 2,
  'an end bound works too');

-- Non-members see nothing.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.group_leaderboard('10000000-0000-0000-0000-000000000001')), 0, 'non-members get no rows');

-- my_totals: per group and currency.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select result_cents from public.my_totals() where currency = 'USD' and game_kind = 'poker_cash'), 1500::bigint,
  'my USD poker total (live session ignored)');
select is((select result_cents from public.my_totals() where currency = 'CAD'), 700::bigint, 'other currencies are separate');
select is((select result_cents from public.my_totals('2026-12-01 00:00Z') where currency = 'USD' and game_kind = 'poker_cash'), 1000::bigint,
  'my totals can be limited to a time range');

select * from finish();
rollback;
