-- Session names and logs. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member');
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', now() - interval '5 hours', now() - interval '1 hour'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', now() - interval '4 days', now() - interval '3 days');
insert into public.session_players (session_id, user_id, display_name, is_live, cash_out_cents) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alice', false, 0),
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Bob', false, 0),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'Bob', false, 0);

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select name from public.rename_session('20000000-0000-0000-0000-000000000001', '  Big Friday  ')), 'Big Friday', 'the host can name the session');
select is((select name from public.rename_session('20000000-0000-0000-0000-000000000001', '')), null, 'a blank name goes back to automatic');
select lives_ok($$ select public.set_group_log('20000000-0000-0000-0000-000000000001', 'Great night, Bob ran hot.') $$, 'the host writes the group log');
select is((select group_log from public.sessions where id = '20000000-0000-0000-0000-000000000001'), 'Great night, Bob ran hot.', 'saved');
select throws_ok($$ select public.set_group_log('20000000-0000-0000-0000-000000000002', 'late') $$, 'P0001', 'log_closed', 'logs close 48 hours after the end');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.set_group_log('20000000-0000-0000-0000-000000000001', 'mine now') $$, 'P0001', 'not_allowed', 'only the host writes the group log');
select throws_ok($$ select public.rename_session('20000000-0000-0000-0000-000000000001', 'x') $$, 'P0001', 'not_allowed', 'only the host renames');
select lives_ok($$ select public.set_my_log('20000000-0000-0000-0000-000000000001', 'Rivered twice.') $$, 'a player writes their own log');
select is((select log from public.session_players where user_id = '00000000-0000-0000-0000-00000000000b' and session_id = '20000000-0000-0000-0000-000000000001'), 'Rivered twice.', 'saved on their seat');
select lives_ok($$ select public.set_my_log('20000000-0000-0000-0000-000000000001', '   ') $$, 'blank clears it');
select throws_ok($$ select public.set_my_log('20000000-0000-0000-0000-000000000001', repeat('x', 2001)) $$, 'P0001', 'text_too_long', 'logs have a length limit');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.set_my_log('20000000-0000-0000-0000-000000000002', 'not mine') $$, 'P0001', 'not_allowed', 'you can only log sessions you played');

select * from finish();
rollback;
