-- Task 10: account deletion, blocking, reporting. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(19);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'd@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave');
-- Alice owns Friday (Bob is admin, Carol member) and Solo (just her).
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1'),
  ('10000000-0000-0000-0000-000000000002', 'Solo', '00000000-0000-0000-0000-00000000000a', 't2');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'admin'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'owner');
-- One ended session with results; one live session Alice started with Carol in it.
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-01 20:00Z', '2026-12-02 01:00Z'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'live', '2026-12-12 20:00Z', null);
insert into public.session_players (id, session_id, user_id, display_name, is_live) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Bob', false),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Alice', true),
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000c', 'Carol', true);
insert into public.session_results (session_id, player_id, game_kind, result_cents) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', 1000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'poker_cash', -1000);

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

-- Only the server can anonymize.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.anonymize_user('00000000-0000-0000-0000-00000000000b') $$, '42501', null,
  'signed-in users cannot call anonymize_user');

-- Blocking and reporting.
select lives_ok($$ select public.block_user('00000000-0000-0000-0000-00000000000d') $$, 'you can block someone');
select lives_ok($$ select public.block_user('00000000-0000-0000-0000-00000000000d') $$, 'blocking twice is fine');
select throws_ok($$ select public.block_user('00000000-0000-0000-0000-00000000000a') $$, 'P0001', 'invalid_user', 'you cannot block yourself');
select is((select count(*)::int from public.blocks), 1, 'you see your own block');
select lives_ok($$ select public.report_user('00000000-0000-0000-0000-00000000000d', 'Rude in chat') $$, 'you can report someone');
select throws_ok($$ select public.report_user('00000000-0000-0000-0000-00000000000d', '  ') $$, 'P0001', 'invalid_reason', 'a report needs a reason');
select is((select count(*)::int from public.reports), 0, 'reports are never readable in the app');

-- Dave, blocked by Friday's owner, can't join with the invite link; Carol's view of blocks is empty.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ select public.request_to_join('t1') $$, 'P0001', 'invalid_invite', 'a blocked person cannot ask to join the owner''s group');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.unblock_user('00000000-0000-0000-0000-00000000000d') $$, 'you can unblock');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select lives_ok($$ select public.request_to_join('t1') $$, 'after unblocking they can ask to join');

-- Alice deletes her account (as the Edge Function would).
reset role;
set local role service_role;
select lives_ok($$ select public.anonymize_user('00000000-0000-0000-0000-00000000000a') $$, 'the server can anonymize a user');
reset role;

select is((select display_name from public.session_players where id = '30000000-0000-0000-0000-000000000001'), 'Alice',
  'her past seat keeps her name');
select is((select user_id from public.session_players where id = '30000000-0000-0000-0000-000000000001'), null,
  'but is no longer linked to her');
select is((select count(*)::int from public.session_results where session_id = '20000000-0000-0000-0000-000000000001'), 2,
  'everyone''s results are untouched');
select is((select owner_id from public.groups where id = '10000000-0000-0000-0000-000000000001'),
  '00000000-0000-0000-0000-00000000000b'::uuid, 'her group passes to the admin');
select is((select owner_id from public.sessions where id = '20000000-0000-0000-0000-000000000002'),
  '00000000-0000-0000-0000-00000000000c'::uuid, 'her live session passes to another player');

select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-00000000000a'), 0, 'her profile is gone');
select is((select count(*)::int from public.groups where id = '10000000-0000-0000-0000-000000000002'), 0,
  'a group with nobody else in it is deleted');

select * from finish();
rollback;
