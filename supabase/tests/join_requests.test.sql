-- Join requests and adding members directly. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'd@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'e@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave'),
  ('00000000-0000-0000-0000-00000000000e', 'erin', 'Erin');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'admin'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member');
-- Erin has blocked Alice.
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000a');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.is_member(p_user text) returns boolean language sql as $$
  select exists (select 1 from public.group_members where group_id = '10000000-0000-0000-0000-000000000001' and user_id = p_user::uuid);
$$;

-- Dave opens the link: a request, not membership.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select status from public.request_to_join('t1')), 'requested', 'opening the link sends a request');
select is((select status from public.request_to_join('t1')), 'requested', 'opening it twice is fine');
select ok(not pg_temp.is_member('00000000-0000-0000-0000-00000000000d'), 'Dave is not in yet');
select is((select count(*)::int from public.group_join_requests), 1, 'Dave sees his own request');
select is((select count(*)::int from public.sessions), 0, 'and cannot see group data yet');

-- A plain member can't see or approve requests.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.group_join_requests), 0, 'members cannot see join requests');
select throws_ok($$ select public.approve_join_request('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d') $$,
  'P0001', 'not_allowed', 'members cannot approve requests');
select throws_ok($$ select public.add_group_member('10000000-0000-0000-0000-000000000001', 'erin') $$,
  'P0001', 'not_allowed', 'members cannot add people');

-- The admin sees and approves it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.group_join_requests), 1, 'admins see join requests');
select lives_ok($$ select public.approve_join_request('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d') $$,
  'an admin approves the request');
select ok(pg_temp.is_member('00000000-0000-0000-0000-00000000000d'), 'Dave is in');
select throws_ok($$ select public.approve_join_request('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d') $$,
  'P0001', 'no_request', 'approving twice is an error');

-- Once in, the link says so.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select status from public.request_to_join('t1')), 'member', 'members opening the link are told they are in');

-- Adding by username: straight in. Not for unknown names or people who blocked you.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.add_group_member('10000000-0000-0000-0000-000000000001', 'erin') $$,
  'P0001', 'invalid_user', 'you cannot add someone who blocked you');
select throws_ok($$ select public.add_group_member('10000000-0000-0000-0000-000000000001', 'nobody') $$,
  'P0001', 'invalid_user', 'unknown usernames are rejected');
reset role;
delete from public.blocks;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select username::text from public.add_group_member('10000000-0000-0000-0000-000000000001', ' Erin ')), 'erin',
  'the owner adds Erin by username (any case)');

select * from finish();
rollback;
