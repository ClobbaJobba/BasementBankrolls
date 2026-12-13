-- Handing over a live session. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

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
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', 'member');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.owner() returns uuid language sql as $$ select owner_id from public.sessions limit 1; $$;

-- Bob starts; Carol and Dave join. Dave cashes out.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
create temp table s as select * from public.start_session('10000000-0000-0000-0000-000000000001');
grant select on s to authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.join_session((select id from s));
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select public.join_session((select id from s));
select public.set_cash_out((select id from public.session_players where user_id = '00000000-0000-0000-0000-00000000000d'), 0);

-- Carol (a plain player) can't take it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.transfer_session_owner((select id from s), '00000000-0000-0000-0000-00000000000c') $$,
  'P0001', 'not_allowed', 'a plain player cannot take over the session');

-- Bob can't hand it to someone who cashed out, or who isn't playing.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.transfer_session_owner((select id from s), '00000000-0000-0000-0000-00000000000d') $$,
  'P0001', 'invalid_new_owner', 'you cannot hand over to someone who has cashed out');
select throws_ok($$ select public.transfer_session_owner((select id from s), '00000000-0000-0000-0000-00000000000a') $$,
  'P0001', 'invalid_new_owner', 'you cannot hand over to someone not in the session');

-- Bob hands it to Carol; now Carol can end it and Bob can't.
select lives_ok($$ select public.transfer_session_owner((select id from s), '00000000-0000-0000-0000-00000000000c') $$,
  'the owner can hand the session to a player');
select is(pg_temp.owner(), '00000000-0000-0000-0000-00000000000c'::uuid, 'Carol owns it now');
select throws_ok($$ select public.transfer_session_owner((select id from s), '00000000-0000-0000-0000-00000000000b') $$,
  'P0001', 'not_allowed', 'the old owner has no special rights any more');

-- Alice (group owner, not playing) can reassign it, e.g. if Carol's phone died.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.transfer_session_owner((select id from s), '00000000-0000-0000-0000-00000000000b') $$,
  'the group owner can reassign a session');
select is(pg_temp.owner(), '00000000-0000-0000-0000-00000000000b'::uuid, 'Bob owns it again');

-- Ended sessions can't be handed over.
reset role;
update public.session_players set is_live = false, cash_out_cents = 0 where session_id = (select id from s);
update public.sessions set status = 'ended', ended_at = now() where id = (select id from s);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.transfer_session_owner((select id from s), '00000000-0000-0000-0000-00000000000c') $$,
  'P0001', 'session_ended', 'ended sessions cannot be handed over');

select * from finish();
rollback;
