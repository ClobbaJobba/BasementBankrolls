-- Invite codes: short, typed in any case, and personal groups can't be joined.
begin;
create extension if not exists pgtap with schema extensions;

select plan(7);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table g as select * from public.create_group('Friday', 'USD');
grant select on g to authenticated;
select ok((select invite_token ~ '^[A-HJ-NP-Z2-9]{6}$' from g), 'a new group gets a 6-character code');

-- Bob types it in lower case with a dash in the middle.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is(
  (select status from public.request_to_join(lower(substr((select invite_token from g), 1, 3)) || '-' || lower(substr((select invite_token from g), 4)))),
  'requested', 'codes ignore case, spaces and dashes, and still need approval');
select throws_ok($$ select public.request_to_join('ZZZZZZ') $$, 'P0001', 'invalid_invite', 'a wrong code is rejected');

-- A new code replaces the old one.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table new_code as select public.reset_invite_token((select id from g)) as code;
grant select on new_code to authenticated;
select ok((select code ~ '^[A-HJ-NP-Z2-9]{6}$' from new_code), 'a reset code is a code too');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.request_to_join((select invite_token from g)) $$, 'P0001', 'invalid_invite', 'the old code stops working');

-- Alice's personal group has a code too, but nobody can use it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.save_personal_log(null, 'Casino', now() - interval '3 hours', now(), 10000, 12000, null);
reset role;
create temp table personal as select invite_token from public.groups where is_personal;
grant select on personal to authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.request_to_join((select invite_token from personal)) $$, 'P0001', 'invalid_invite',
  'a personal group cannot be joined');
reset role;
select is((select count(*)::int from public.group_join_requests where group_id = (select id from public.groups where is_personal)), 0,
  'and no request is made');

select * from finish();
rollback;
