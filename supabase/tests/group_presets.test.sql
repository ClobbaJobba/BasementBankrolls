-- Group presets and chip stacks. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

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
insert into public.groups (id, name, owner_id, invite_token)
values ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
-- Alice owns it, Bob and Carol are members, Dave isn't in it.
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

create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

-- Bob (a member) adds a preset for the group, and copies one of his own in.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
insert into ids select 'g1', (public.create_group_preset('10000000-0000-0000-0000-000000000001', 'Friday $20', 'poker_cash',
  '{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20, "defaultBuyInCents": 2000}'::jsonb)).id;
insert into ids select 'mine', (public.create_preset('Deep stack', 'poker_cash', '{"variant": "NLH", "smallBlindCents": 25, "bigBlindCents": 50}'::jsonb)).id;
insert into ids select 'g2', (public.copy_preset((select v from ids where k = 'mine'), '10000000-0000-0000-0000-000000000001')).id;
select is((select count(*)::int from public.game_presets where group_id = '10000000-0000-0000-0000-000000000001'), 2, 'a member can add and copy presets into the group');
select is((select created_by from public.game_presets where id = (select v from ids where k = 'g2')), '00000000-0000-0000-0000-00000000000b'::uuid, 'a copy into the group counts as added by you');
select is((select owner_id from public.game_presets where id = (select v from ids where k = 'g2')), null, 'a group preset has no player owner');
insert into ids select 's1', (public.save_group_chip_stack('10000000-0000-0000-0000-000000000001', null, 'Home set', '[{"color": "white", "valueCents": 10, "standardCount": 10}]'::jsonb)).id;
select is((select count(*)::int from public.chip_stacks where group_id = '10000000-0000-0000-0000-000000000001'), 1, 'a member can add a chip stack');
insert into ids select 's2', (public.copy_chip_stack((select id from public.chip_stacks where owner_id = '00000000-0000-0000-0000-00000000000b' limit 1), '10000000-0000-0000-0000-000000000001')).id;
select is((select count(*)::int from public.chip_stacks where group_id = '10000000-0000-0000-0000-000000000001'), 2, 'and copy one of theirs in');

-- Carol (another member) sees them and can start from them, but can't change Bob's.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.game_presets where group_id is not null), 2, 'other members can read group presets');
select is((select count(*)::int from public.chip_stacks where group_id is not null), 2, 'and group chip stacks');
select isnt((public.start_session('10000000-0000-0000-0000-000000000001', 'poker_cash', '{}'::jsonb, (select v from ids where k = 'g1'))).id, null, 'any member can start a session from a group preset');
select is((select preset_id from public.sessions order by created_at desc limit 1), (select v from ids where k = 'g1'), 'the session remembers the group preset');
select throws_ok($$ select public.update_preset((select v from ids where k = 'g1'), 'Mine now', '{}'::jsonb) $$, 'not_allowed', 'a member can''t edit someone else''s group preset');
select throws_ok($$ select public.delete_preset((select v from ids where k = 'g1')) $$, 'not_allowed', 'or delete it');
select throws_ok($$ select public.delete_chip_stack((select v from ids where k = 's1')) $$, 'not_allowed', 'or delete their chip stack');
insert into ids select 'saved', (public.copy_preset((select v from ids where k = 'g1'))).id;
select is((select owner_id from public.game_presets where id = (select v from ids where k = 'saved')), '00000000-0000-0000-0000-00000000000c'::uuid, 'a member can save a copy of a group preset to their own list');
select is((select created_by from public.game_presets where id = (select v from ids where k = 'saved')), '00000000-0000-0000-0000-00000000000b'::uuid, 'which remembers who made it');
select throws_ok($$ select public.share_preset((select v from ids where k = 'g1'), array['00000000-0000-0000-0000-00000000000a'::uuid]) $$, 'not_found', 'a group preset can''t be sent to friends');

-- Dave isn't in the group: sees nothing, can't add.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.game_presets where group_id is not null), 0, 'outsiders can''t read group presets');
select is((select count(*)::int from public.chip_stacks where group_id is not null), 0, 'or group chip stacks');
select throws_ok($$ select public.create_group_preset('10000000-0000-0000-0000-000000000001', 'X', 'poker_cash', '{}'::jsonb) $$, 'not_allowed', 'outsiders can''t add presets');

-- Bob can edit his own; Alice (owner) can edit anyone's.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((public.update_preset((select v from ids where k = 'g1'), 'Friday $25', '{}'::jsonb)).name, 'Friday $25', 'whoever added a group preset can edit it');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.delete_chip_stack((select v from ids where k = 's2')) $$, 'the owner can remove anyone''s chip stack');

-- Owner and admins only.
select is((public.update_group_settings('10000000-0000-0000-0000-000000000001', 'Friday', 'USD', 'members', 'admins')).preset_editors, 'admins', 'the owner can limit adding to owner and admins');
select is((public.update_group_settings('10000000-0000-0000-0000-000000000001', 'Friday', 'USD', 'members')).preset_editors, 'admins', 'leaving the setting out keeps it');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.create_group_preset('10000000-0000-0000-0000-000000000001', 'X', 'poker_cash', '{}'::jsonb) $$, 'not_allowed', 'then members can''t add presets');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.update_preset((select v from ids where k = 'g1'), 'Friday $20', '{}'::jsonb) $$, 'but can still edit the ones they added');

select * from finish();
rollback;
