-- Cash-out times for the session activity log. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(5);

insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000a', 'a@test.local');
insert into public.profiles (id, username, display_name) values ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice');
insert into public.groups (id, name, owner_id, invite_token, currency) values
  ('10000000-0000-0000-0000-000000000001', 'Basement', '00000000-0000-0000-0000-00000000000a', 't1', 'USD');
insert into public.sessions (id, group_id, owner_id, status, game_kind) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'live', 'poker_cash');
insert into public.session_players (id, session_id, user_id, display_name) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alice');

select is((select cash_out_at from public.session_players where id = '30000000-0000-0000-0000-000000000001'), null,
  'no cash-out, no time');

update public.session_players set cash_out_cents = 5000 where id = '30000000-0000-0000-0000-000000000001';
select isnt((select cash_out_at from public.session_players where id = '30000000-0000-0000-0000-000000000001'), null,
  'cashing out stamps the time');

-- Pretend it was an hour ago, then the host changes the amount.
alter table public.session_players disable trigger session_players_stamp_cash_out;
update public.session_players set cash_out_at = '2026-12-13 21:00Z' where id = '30000000-0000-0000-0000-000000000001';
alter table public.session_players enable trigger session_players_stamp_cash_out;
update public.session_players set cash_out_cents = 6000 where id = '30000000-0000-0000-0000-000000000001';
select is((select cash_out_at from public.session_players where id = '30000000-0000-0000-0000-000000000001'),
  '2026-12-13 21:00Z'::timestamptz, 'changing the amount keeps the original time');

update public.session_players set cash_out_at = now() where id = '30000000-0000-0000-0000-000000000001';
select is((select cash_out_at from public.session_players where id = '30000000-0000-0000-0000-000000000001'),
  '2026-12-13 21:00Z'::timestamptz, 'the time cannot be rewritten directly');

update public.session_players set cash_out_cents = null where id = '30000000-0000-0000-0000-000000000001';
select is((select cash_out_at from public.session_players where id = '30000000-0000-0000-0000-000000000001'), null,
  'clearing the cash-out clears its time');

select * from finish();
rollback;
