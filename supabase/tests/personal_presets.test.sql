-- Personal presets: shared with friends, added as your own copy. Run with: npx supabase test db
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
-- Alice and Bob are friends; Carol is a stranger to both.
insert into public.friendships (user_a, user_b) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
insert into public.groups (id, name, owner_id, invite_token)
values ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table p as select * from public.create_preset('Friday NLH', 'poker_cash',
  '{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20}', 'settle');
grant select on p to authenticated;
select is((select owner_id::text from p), '00000000-0000-0000-0000-00000000000a', 'a new preset is yours');
select is((select created_by::text from p), '00000000-0000-0000-0000-00000000000a', 'and you created it');

select throws_ok($$ select public.share_preset((select id from p), array['00000000-0000-0000-0000-00000000000c'::uuid]) $$,
  'P0001', 'not_friends', 'you can only share with friends');
select is(public.share_preset((select id from p), array['00000000-0000-0000-0000-00000000000b'::uuid]), 1, 'sharing with a friend');
select is(public.share_preset((select id from p), array['00000000-0000-0000-0000-00000000000b'::uuid]), 0,
  'sharing again does not send it twice');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.preset_shares), 1, 'the friend sees the share');
select is((select name from public.game_presets where id = (select id from p)), 'Friday NLH', 'and can read the shared preset');
select throws_ok($$ select public.update_preset((select id from p), 'Mine', '{}') $$, 'P0001', 'not_found',
  'but cannot edit it');

create temp table added as select * from public.add_shared_preset((select id from public.preset_shares limit 1));
grant select on added to authenticated;
select is((select owner_id::text from added), '00000000-0000-0000-0000-00000000000b', 'adding it makes your own copy');
select is((select created_by::text from added), '00000000-0000-0000-0000-00000000000a', 'which remembers who created it');
select is((select money_mode from added), 'settle', 'and keeps its settings');
select is((select count(*)::int from public.preset_shares), 0, 'the share is used up');
select lives_ok($$ select public.update_preset((select id from added), 'Bob''s NLH',
  '{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20}') $$, 'you can edit your copy');

-- Dismissing a share.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.share_preset((select id from p), array['00000000-0000-0000-0000-00000000000b'::uuid]);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.dismiss_preset_share((select id from public.preset_shares limit 1)) $$, 'a share can be dismissed');
select is((select count(*)::int from public.game_presets where owner_id = '00000000-0000-0000-0000-00000000000b'), 1,
  'dismissing adds nothing');

-- Group members can read the preset a session was started from (for its name).
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.game_presets), 0, 'a group member cannot see your presets before you use one');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.start_session('10000000-0000-0000-0000-000000000001', p_preset => (select id from p));
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is((select name from public.game_presets), 'Friday NLH', 'but can once a session in the group uses it');

select * from finish();
rollback;
