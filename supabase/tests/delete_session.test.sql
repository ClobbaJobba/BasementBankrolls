-- Deleting sessions: only the person who made it, or the group owner, and only once it has ended.
begin;
create extension if not exists pgtap with schema extensions;

select plan(10);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

-- Bob starts a session, Carol joins and buys in, then Bob hands it to Carol.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
create temp table s1 as select * from public.start_session('10000000-0000-0000-0000-000000000001');
grant select on s1 to authenticated;
reset role;
select is((select created_by from public.sessions where id = (select id from s1)), '00000000-0000-0000-0000-00000000000b'::uuid,
  'the session remembers who made it');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.join_session((select id from s1));
select public.add_buy_in((select id from public.session_players where user_id = '00000000-0000-0000-0000-00000000000c'), 1000);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.transfer_session_owner((select id from s1), '00000000-0000-0000-0000-00000000000c');

-- Nobody can delete it while it's live, not even the person who made it.
select throws_ok($$ select public.delete_session((select id from s1)) $$, 'P0001', 'session_live',
  'a live session cannot be deleted');
reset role;
update public.sessions set status = 'ended', ended_at = now() where id = (select id from s1);

-- Carol runs it now, but didn't make it, and isn't the group owner.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.delete_session((select id from s1)) $$, 'P0001', 'not_allowed',
  'running a session handed to you is not enough to delete it');

-- Bob made it, so he can delete it, along with everything in it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.delete_session((select id from s1)) $$, 'the person who made a session can delete it');
reset role;
select is((select count(*)::int from public.sessions where id = (select id from s1)), 0, 'the session is gone');
select is((select count(*)::int from public.buy_ins), 0, 'and its buy-ins');
select is((select count(*)::int from public.session_players), 0, 'and its players');

-- The group owner can delete anyone's session.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
create temp table s2 as select * from public.start_session('10000000-0000-0000-0000-000000000001');
grant select on s2 to authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.delete_session((select id from s2)) $$, 'P0001', 'session_live',
  'the group owner cannot delete a live session either');
reset role;
update public.sessions set status = 'ended', ended_at = now() where id = (select id from s2);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.delete_session((select id from s2)) $$, 'P0001', 'not_allowed', 'other members cannot delete it');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.delete_session((select id from s2)) $$, 'the group owner can delete any session in the group');

select * from finish();
rollback;
