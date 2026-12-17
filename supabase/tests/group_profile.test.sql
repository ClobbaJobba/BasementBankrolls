-- Group pictures and descriptions: owners and admins only. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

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
insert into storage.objects (bucket_id, name) values
  ('group-pictures', '10000000-0000-0000-0000-000000000001/pic.jpg');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

-- A regular member can't change either.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.set_group_description('10000000-0000-0000-0000-000000000001', 'Hi') $$,
  'P0001', 'not_allowed', 'a member cannot set the description');
select throws_ok($$ select public.set_group_picture('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001/pic.jpg') $$,
  'P0001', 'not_allowed', 'a member cannot set the picture');
select ok(not private.can_manage_group_folder('10000000-0000-0000-0000-000000000001/x.jpg'), 'a member cannot upload to the group folder');

-- An admin can.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select ok(private.can_manage_group_folder('10000000-0000-0000-0000-000000000001/x.jpg'), 'an admin can upload to the group folder');
select ok(not private.can_manage_group_folder('not-a-group/x.jpg'), 'a folder that is not a group id is refused');
select lives_ok($$ select public.set_group_description('10000000-0000-0000-0000-000000000001', '  Friday night 1/2  ') $$,
  'an admin sets the description');
select is((select description from public.groups where id = '10000000-0000-0000-0000-000000000001'),
  'Friday night 1/2', 'the description is trimmed and saved');
select throws_ok($$ select public.set_group_description('10000000-0000-0000-0000-000000000001', repeat('x', 301)) $$,
  'P0001', 'invalid_description', 'descriptions are 300 characters at most');

-- The owner sets the picture; it must be a file in the group's own folder.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.set_group_picture('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001/missing.jpg') $$,
  'P0001', 'invalid_photo', 'the file must exist');
select lives_ok($$ select public.set_group_picture('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001/pic.jpg') $$,
  'the owner sets the picture');
select is((select avatar_url from public.groups where id = '10000000-0000-0000-0000-000000000001'),
  '10000000-0000-0000-0000-000000000001/pic.jpg', 'the picture is saved');

-- Blank text clears the description.
select public.set_group_description('10000000-0000-0000-0000-000000000001', '   ');
select is((select description from public.groups where id = '10000000-0000-0000-0000-000000000001'),
  null, 'blank text clears the description');

select * from finish();
rollback;
