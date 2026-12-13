-- Buy-in approval, and players being locked out of numbers the host has approved.
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.carol() returns uuid language sql as $$
  select id from public.session_players where user_id = '00000000-0000-0000-0000-00000000000c';
$$;

-- Alice hosts; Carol joins and buys in twice herself.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table s as select * from public.start_session('10000000-0000-0000-0000-000000000001');
grant select on s to authenticated;
select public.add_buy_in((select id from public.session_players where user_id = '00000000-0000-0000-0000-00000000000a'), 2000);
reset role;
select is((select approved from public.buy_ins where amount_cents = 2000), true, 'the host''s own buy-in is approved straight away');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.join_session((select id from s));
select public.add_buy_in(pg_temp.carol(), 1000);
select public.add_buy_in(pg_temp.carol(), 500);
reset role;
select is((select count(*)::int from public.buy_ins where player_id = pg_temp.carol() and not approved), 2, 'a player''s own buy-ins wait for approval');

-- Before approval, Carol can take one back.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select lives_ok($$ select public.remove_buy_in((select id from public.buy_ins where amount_cents = 500)) $$,
  'a player can remove a buy-in the host has not approved');

-- Only the host approves.
select throws_ok($$ select public.approve_buy_ins(pg_temp.carol()) $$, 'P0001', 'not_allowed', 'players cannot approve buy-ins');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(public.approve_buy_ins(pg_temp.carol()), 1, 'the host approves Carol''s pending buy-in');

-- Now Carol can't remove it, but the host can.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.remove_buy_in((select id from public.buy_ins where amount_cents = 1000)) $$,
  'P0001', 'already_approved', 'a player cannot remove an approved buy-in');
select lives_ok($$ select public.add_buy_in(pg_temp.carol(), 700) $$, 'a player can still add another buy-in');

-- Cash-outs: once approved, only the host can change them.
select public.set_cash_out(pg_temp.carol(), 1200);
select lives_ok($$ select public.set_cash_out(pg_temp.carol(), 1300) $$, 'a player can change a cash-out the host has not approved');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.approve_cash_out(pg_temp.carol());
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.set_cash_out(pg_temp.carol(), 9999) $$, 'P0001', 'already_approved',
  'a player cannot change an approved cash-out');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.set_cash_out(pg_temp.carol(), 1400) $$, 'the host can change an approved cash-out');
select lives_ok($$ select public.remove_buy_in((select id from public.buy_ins where amount_cents = 1000)) $$,
  'the host can remove an approved buy-in');
reset role;
select is((select cash_out_cents from public.session_players where id = pg_temp.carol()), 1400::bigint, 'the host''s change stuck');

select * from finish();
rollback;
