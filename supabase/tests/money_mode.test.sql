-- Settle up: a session's money mode (bank or settle), remembered by presets. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob');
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

-- Presets: bank unless asked, and editing without a mode keeps it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table bank_preset as select * from public.create_preset('10000000-0000-0000-0000-000000000001', 'Friday NLH', 'poker_cash',
  '{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20}');
create temp table settle_preset as select * from public.create_preset('10000000-0000-0000-0000-000000000001', 'No bank', 'poker_cash',
  '{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20}', 'settle');
grant select on bank_preset, settle_preset to authenticated;
select is((select money_mode from bank_preset), 'bank', 'a preset is a bank game unless told otherwise');
select is((select money_mode from settle_preset), 'settle', 'a preset can remember settle up');
select is((select money_mode from public.update_preset((select id from settle_preset), 'No bank 2',
  '{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20}')), 'settle', 'editing a preset without a mode keeps it');
select is((select money_mode from public.update_preset((select id from settle_preset), 'No bank 2',
  '{"variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20}', 'bank')), 'bank', 'editing a preset can change its mode');
select throws_ok($$ select public.create_preset('10000000-0000-0000-0000-000000000001', 'Bad', 'poker_cash', '{}', 'iou') $$,
  'P0001', 'invalid_money_mode', 'an unknown preset mode is rejected');

-- Sessions: bank by default, settle when asked, the preset's mode when started from one.
create temp table s1 as select * from public.start_session('10000000-0000-0000-0000-000000000001');
grant select on s1 to authenticated;
select is((select money_mode from s1), 'bank', 'a session is a bank game by default');
select throws_ok($$ select public.start_session('10000000-0000-0000-0000-000000000001', p_money_mode => 'iou') $$,
  'P0001', 'invalid_money_mode', 'an unknown session mode is rejected');
reset role;
delete from public.sessions;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select money_mode from public.start_session('10000000-0000-0000-0000-000000000001', p_money_mode => 'settle')),
  'settle', 'a session can be settle up');
reset role;
delete from public.sessions;
update public.game_presets set money_mode = 'settle' where name = 'No bank 2';

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select money_mode from public.start_session('10000000-0000-0000-0000-000000000001',
  p_preset => (select id from settle_preset))), 'settle', 'starting from a preset takes its mode');
reset role;
delete from public.sessions;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select money_mode from public.start_session('10000000-0000-0000-0000-000000000001',
  p_preset => (select id from settle_preset), p_money_mode => 'bank')), 'bank', 'the starter can override the preset''s mode');
select is((select money_mode from public.sessions limit 1), 'bank', 'members can read a session''s mode');
reset role;

select throws_ok($$ insert into public.sessions (group_id, money_mode) values ('10000000-0000-0000-0000-000000000001', 'iou') $$,
  '23514', null, 'the column only accepts bank or settle');

select * from finish();
rollback;
