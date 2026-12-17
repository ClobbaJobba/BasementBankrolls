-- Custom leaderboard tier names and emoji: owners and admins only. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol');
insert into public.groups (id, name, owner_id, invite_token, currency) values
  ('10000000-0000-0000-0000-000000000001', 'Basement', '00000000-0000-0000-0000-00000000000a', 't1', 'USD');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'admin'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select is((select tiers from public.groups where id = '10000000-0000-0000-0000-000000000001'),
  null, 'a new group uses the default tiers');

-- A regular member can't change them.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.set_group_tiers('10000000-0000-0000-0000-000000000001', null) $$,
  'P0001', 'not_allowed', 'a member cannot change the tiers');

-- An admin can; names and badges are trimmed.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.set_group_tiers('10000000-0000-0000-0000-000000000001',
  '[{"name":" Whale ","badge":"🐳"},{"name":"Shark","badge":"🦈"},{"name":"Tuna","badge":"🐟"},{"name":"Minnow","badge":"🐠"},{"name":"Bait","badge":"🪱"}]') $$,
  'an admin sets the tiers');
select is((select tiers -> 0 from public.groups where id = '10000000-0000-0000-0000-000000000001'),
  '{"name":"Whale","badge":"🐳"}'::jsonb, 'names are trimmed and saved');

-- Bad input is refused.
select throws_ok($$ select public.set_group_tiers('10000000-0000-0000-0000-000000000001', '[{"name":"A","badge":"a"}]') $$,
  'P0001', 'invalid_tiers', 'there must be exactly 5 tiers');
select throws_ok($$ select public.set_group_tiers('10000000-0000-0000-0000-000000000001',
  '[{"name":"  ","badge":"a"},{"name":"B","badge":"b"},{"name":"C","badge":"c"},{"name":"D","badge":"d"},{"name":"E","badge":"e"}]') $$,
  'P0001', 'invalid_tiers', 'a blank name is refused');
select throws_ok($$ select public.set_group_tiers('10000000-0000-0000-0000-000000000001',
  '[{"name":"A"},{"name":"B","badge":"b"},{"name":"C","badge":"c"},{"name":"D","badge":"d"},{"name":"E","badge":"e"}]') $$,
  'P0001', 'invalid_tiers', 'every tier needs a badge');

-- The owner resets to the defaults with null.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.set_group_tiers('10000000-0000-0000-0000-000000000001', null) $$,
  'the owner resets the tiers');
select is((select tiers from public.groups where id = '10000000-0000-0000-0000-000000000001'),
  null, 'null goes back to the defaults');

select * from finish();
rollback;
