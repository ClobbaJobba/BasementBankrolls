-- Saved chip stacks. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(17);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol');
insert into public.friendships (user_a, user_b) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
insert into public.groups (id, name, owner_id, invite_token)
values ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select name from public.chip_stacks), '$20 buy-in', 'a new player starts with the $20 stack');
select is((select sum((c->>'valueCents')::int * (c->>'standardCount')::int)::int
             from public.chip_stacks, jsonb_array_elements(chips) c), 2000, 'which adds up to $20');

create temp table st as select * from public.save_chip_stack(null, 'Big game',
  '[{"color": "red", "valueCents": 500, "standardCount": 20}]');
grant select on st to authenticated;
select is((select count(*)::int from public.chip_stacks), 2, 'you can save a stack');
select throws_ok($$ select public.save_chip_stack(null, 'Bad', '[]') $$, 'P0001', 'invalid_chips', 'a stack needs chips');
select throws_ok($$ select public.save_chip_stack(null, ' ', '[{"color": "red", "valueCents": 5}]') $$,
  'P0001', 'invalid_stack_name', 'and a name');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.chip_stacks), 1, 'you only see your own stacks');
select throws_ok($$ select public.delete_chip_stack((select id from st)) $$, 'P0001', 'not_found', 'and cannot delete others''');

-- A session can play with chips and no fixed stakes.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select settings->'chips'->0->>'color' from public.start_session('10000000-0000-0000-0000-000000000001',
  p_settings => '{"chips": [{"color": "red", "valueCents": 500, "standardCount": 20}]}')), 'red',
  'a custom game can have chips');
-- Sharing, like presets.
select throws_ok($$ select public.share_chip_stack((select id from st), array['00000000-0000-0000-0000-00000000000c'::uuid]) $$,
  'P0001', 'not_friends', 'stacks are only shared with friends');
select is(public.share_chip_stack((select id from st), array['00000000-0000-0000-0000-00000000000b'::uuid]), 1, 'sharing a stack');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select name from public.chip_stacks where id = (select id from st)), 'Big game', 'the friend can see the shared stack');
create temp table added as select * from public.add_shared_chip_stack((select id from public.chip_stack_shares limit 1));
grant select on added to authenticated;
select is((select owner_id::text from added), '00000000-0000-0000-0000-00000000000b', 'adding it makes your own copy');
select is((select created_by::text from added), '00000000-0000-0000-0000-00000000000a', 'which remembers who created it');
select is((select count(*)::int from public.chip_stack_shares), 0, 'the share is used up');
select throws_ok($$ select public.dismiss_chip_stack_share(gen_random_uuid()) $$, 'P0001', 'not_found', 'dismissing a missing share');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.delete_chip_stack((select id from st)) $$, 'you can delete your stack');
select is((select count(*)::int from public.chip_stacks), 1, 'and it is gone');

select * from finish();
rollback;
