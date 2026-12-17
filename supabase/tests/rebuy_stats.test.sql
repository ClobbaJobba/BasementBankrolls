-- Rebuys in my_results, for comeback rate and most rebuys. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(4);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob');
insert into public.groups (id, name, owner_id, invite_token, currency, is_personal) values
  ('10000000-0000-0000-0000-000000000001', 'Personal', '00000000-0000-0000-0000-00000000000a', 't1', 'USD', true),
  ('10000000-0000-0000-0000-000000000002', 'Basement', '00000000-0000-0000-0000-00000000000a', 't2', 'USD', false);
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'member');

-- P: a personal poker log named "Bellagio", with a note about a river card.
-- G: a group poker game in Basement, 4 hours long.
-- F: a flip in Basement.
insert into public.sessions (id, group_id, owner_id, status, game_kind, name, started_at, ended_at, created_at) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
   'ended', 'poker_cash', 'Bellagio 1/2', '2026-12-01 12:00Z', '2026-12-01 12:00Z', '2026-12-01 13:00Z'),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a',
   'ended', 'poker_cash', 'Friday game', '2026-12-05 20:00Z', '2026-12-06 00:00Z', '2026-12-05 20:00Z'),
  ('20000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a',
   'ended', 'flips', null, '2026-12-07 12:00Z', '2026-12-07 12:00Z', '2026-12-07 12:00Z');
insert into public.session_players (id, session_id, user_id, display_name, is_live, log) values
  ('30000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Alice', false, 'Hit the river twice'),
  ('30000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 'Alice', false, null),
  ('30000000-0000-0000-0000-0000000000b2', '20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Bob', false, null),
  ('30000000-0000-0000-0000-00000000000c', '20000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a', 'Alice', false, null),
  ('30000000-0000-0000-0000-0000000000c2', '20000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000b', 'Bob', false, null);
insert into public.buy_ins (session_id, player_id, amount_cents) values
  ('20000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 20000),
  ('20000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', 10000),
  ('20000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', 5000),
  ('20000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', 5000);
insert into public.flip_logs (session_id, price_cents, winner_id) values
  ('20000000-0000-0000-0000-00000000000c', 2000, '30000000-0000-0000-0000-0000000000c2');
insert into public.session_results (session_id, player_id, game_kind, result_cents) values
  ('20000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 'poker_cash', 15000),
  ('20000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', 'poker_cash', -5000),
  ('20000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000b2', 'poker_cash', 5000),
  ('20000000-0000-0000-0000-00000000000c', '30000000-0000-0000-0000-00000000000c', 'flips', -2000),
  ('20000000-0000-0000-0000-00000000000c', '30000000-0000-0000-0000-0000000000c2', 'flips', 2000);

select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

select is((select rebuys from public.my_results() where session_id = '20000000-0000-0000-0000-00000000000b'), 2,
  'three buy-ins is two rebuys');
select is((select rebuys from public.my_results() where session_id = '20000000-0000-0000-0000-00000000000a'), 0,
  'one buy-in is no rebuys');
select is((select rebuys from public.my_results() where game_kind = 'flips'), 0, 'flips have no rebuys');
select is((select stake_cents from public.my_results() where session_id = '20000000-0000-0000-0000-00000000000b'), 20000::bigint,
  'stakes still add up');

select * from finish();
rollback;
