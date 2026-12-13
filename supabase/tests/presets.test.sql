-- Task 7a: game presets. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(13);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'd@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave');
insert into public.groups (id, name, owner_id, invite_token)
values ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
create temp table p as select * from public.create_preset('10000000-0000-0000-0000-000000000001', '10/20c NLH', 'poker_cash',
  '{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20, "defaultBuyInCents": 2000}');
grant select on p to authenticated;
select is((select name from p), '10/20c NLH', 'a member can create a preset when members can start sessions');

select throws_ok($$ select public.create_preset('10000000-0000-0000-0000-000000000001', 'Bad', 'poker_cash',
  '{"variant": "NLH", "smallBlindCents": 20, "bigBlindCents": 10}') $$, 'P0001', 'invalid_settings',
  'big blind smaller than small blind is rejected');
select throws_ok($$ select public.create_preset('10000000-0000-0000-0000-000000000001', 'Bad', 'poker_cash',
  '{"variant": "NLH", "smallBlindCents": 0, "bigBlindCents": 10}') $$, 'P0001', 'invalid_settings',
  'a zero small blind is rejected');
select throws_ok($$ select public.create_preset('10000000-0000-0000-0000-000000000001', 'Bad', 'poker_cash',
  '{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20, "minBuyInCents": 5000, "maxBuyInCents": 1000}') $$,
  'P0001', 'invalid_settings', 'a max buy-in below the min is rejected');
select throws_ok($$ select public.create_preset('10000000-0000-0000-0000-000000000001', '  ', 'poker_cash',
  '{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20}') $$, 'P0001', 'invalid_preset_name', 'a blank name is rejected');
select throws_ok($$ select public.create_preset('10000000-0000-0000-0000-000000000001', 'X', 'blackjack', '{}') $$,
  'P0001', 'unknown_game', 'presets are only for known game types');

-- Non-members see nothing and can't create.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.game_presets), 0, 'non-members cannot see presets');
select throws_ok($$ select public.create_preset('10000000-0000-0000-0000-000000000001', 'X', 'poker_cash',
  '{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20}') $$, 'P0001', 'not_allowed', 'non-members cannot create presets');

-- Starting from a preset copies its settings; editing the preset later doesn't change the session.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
create temp table s as select * from public.start_session('10000000-0000-0000-0000-000000000001', p_preset => (select id from p));
grant select on s to authenticated;
select is((select settings->>'bigBlindCents' from s), '20', 'the session copies the preset''s blinds');
select is((select preset_id from s), (select id from p), 'the session remembers which preset it came from');
select lives_ok($$ select public.update_preset((select id from p), '25/50c NLH',
  '{"variant": "NLH", "smallBlindCents": 25, "bigBlindCents": 50}') $$, 'presets can be edited');
select is((select settings->>'bigBlindCents' from public.sessions where id = (select id from s)), '20',
  'editing a preset does not change past sessions');

-- Deleting a preset keeps sessions that used it.
select lives_ok($$ select public.delete_preset((select id from p)) $$, 'presets can be deleted');

select * from finish();
rollback;
