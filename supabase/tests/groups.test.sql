-- Task 6: groups and invite links. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(21);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol');

-- Helper: act as a given user for the statements that follow.
create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

-- Alice creates a group.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table g as select * from public.create_group('Friday Night', 'CAD');
grant select on g to authenticated;

select is((select name from g), 'Friday Night', 'create_group returns the new group');
select is((select currency::text from g), 'CAD', 'the chosen currency is saved');
select is((select role from public.group_members where group_id = (select id from g)), 'owner', 'the creator is the owner');
select ok((select invite_token ~ '^[A-HJ-NP-Z2-9]{6}$' from g), 'the group gets a 6-character invite code with no look-alike characters');
select throws_ok($$ select public.create_group('   ', 'USD') $$, 'P0001', 'invalid_group_name', 'a blank name is rejected');
select throws_ok($$ select public.create_group('X', 'usd') $$, 'P0001', 'invalid_currency', 'currency must be a 3-letter upper-case code');
select is((select currency::text from public.create_group('Default', null)), 'USD', 'currency defaults to USD');

-- Bob opens the invite link (a join request), and Alice approves it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.request_to_join('nope') $$, 'P0001', 'invalid_invite', 'a wrong invite token is rejected');
select is((select group_id from public.request_to_join((select invite_token from g))), (select id from g), 'the link names the group');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.approve_join_request((select id from g), '00000000-0000-0000-0000-00000000000b') $$, 'the owner approves Bob');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.group_members where group_id = (select id from g)), 2, 'Bob is a member exactly once');
select is(
  (select role from public.group_members where group_id = (select id from g) and user_id = '00000000-0000-0000-0000-00000000000b'),
  'member', 'joiners are regular members');

-- Only owners and admins can change settings.
select throws_ok(
  $$ select public.update_group_settings((select id from g), 'Renamed', 'USD', 'admins') $$,
  'P0001', 'not_allowed', 'a member cannot change group settings');
select throws_ok(
  $$ select public.set_member_role((select id from g), '00000000-0000-0000-0000-00000000000b', 'admin') $$,
  'P0001', 'not_allowed', 'a member cannot promote themselves');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok(
  $$ select public.update_group_settings((select id from g), 'Renamed', 'USD', 'admins') $$,
  'the owner can change settings');
select results_eq(
  $$ select name, currency::text, session_starters from public.groups where id = (select id from g) $$,
  $$ values ('Renamed'::text, 'USD'::text, 'admins'::text) $$,
  'settings are saved');
select lives_ok(
  $$ select public.set_member_role((select id from g), '00000000-0000-0000-0000-00000000000b', 'admin') $$,
  'the owner can make someone an admin');

-- A new invite token stops the old one working.
select isnt((select public.reset_invite_token((select id from g))), (select invite_token from g), 'resetting the invite gives a new token');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.request_to_join((select invite_token from g)) $$, 'P0001', 'invalid_invite', 'the old invite no longer works');

-- When the owner leaves, the admin becomes the owner.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.leave_group((select id from g)) $$, 'the owner can leave');
reset role;
select results_eq(
  $$ select g2.owner_id, m.role from public.groups g2 join public.group_members m on m.group_id = g2.id
     where g2.id = (select id from g) $$,
  $$ values ('00000000-0000-0000-0000-00000000000b'::uuid, 'owner'::text) $$,
  'ownership passes to the admin');

select * from finish();
rollback;
