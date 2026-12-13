-- Flips as their own kind of session, and cash-outs that the host approves.
begin;
create extension if not exists pgtap with schema extensions;

select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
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
create function pg_temp.seat(p_session uuid, p_user text) returns uuid language sql as $$
  select id from public.session_players where session_id = p_session and user_id = p_user::uuid;
$$;

-- Poker: Alice hosts, Carol joins and buys in.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table poker as select * from public.start_session('10000000-0000-0000-0000-000000000001', 'poker_cash');
grant select on poker to authenticated;
select public.add_buy_in(pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000a'), 2000);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.join_session((select id from poker));
select public.add_buy_in(pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000c'), 2000);

-- Carol submits her own cash-out: she's out of the game at once, waiting for approval.
select lives_ok($$ select public.set_cash_out(pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000c'), 3000) $$,
  'a player can submit their own cash-out');
reset role;
select is((select is_live from public.session_players where id = pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000c')),
  false, 'submitting a cash-out frees the player straight away');
select is((select cash_out_approved from public.session_players where id = pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000c')),
  false, 'a self-submitted cash-out waits for the host');

-- Only the host approves.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.approve_cash_out(pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000c')) $$,
  'P0001', 'not_allowed', 'players cannot approve their own cash-out');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.approve_cash_out(pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000a')) $$,
  'P0001', 'no_cash_out', 'there is nothing to approve before a cash-out is submitted');
select lives_ok($$ select public.approve_cash_out(pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000c')) $$,
  'the host approves it');
reset role;
select is((select cash_out_approved from public.session_players where id = pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000c')),
  true, 'it is now approved');

-- Changing an approved cash-out sends it back for approval; the host changing it approves it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.set_cash_out(pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000c'), 3200);
reset role;
select is((select cash_out_approved from public.session_players where id = pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000c')),
  false, 'a player changing their cash-out needs approval again');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.set_cash_out(pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000c'), 3000);
reset role;
select is((select cash_out_approved from public.session_players where id = pg_temp.seat((select id from poker), '00000000-0000-0000-0000-00000000000c')),
  true, 'the host entering a cash-out approves it');

-- Flips: Carol, already cashed out of poker, starts a flips session. Bob joins.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
create temp table fl as select * from public.start_session('10000000-0000-0000-0000-000000000001', 'flips');
grant select on fl to authenticated;
select is((select game_kind from fl), 'flips', 'flips is its own kind of session');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.join_session((select id from fl));

-- Poker actions don't work in a flips session.
select throws_ok($$ select public.add_buy_in(pg_temp.seat((select id from fl), '00000000-0000-0000-0000-00000000000b'), 1000) $$,
  'P0001', 'wrong_game', 'no buy-ins in a flips session');
select throws_ok($$ select public.set_cash_out(pg_temp.seat((select id from fl), '00000000-0000-0000-0000-00000000000b'), 1000) $$,
  'P0001', 'wrong_game', 'no cash-outs in a flips session');

-- Bob flips Carol for $5 and loses; he records it.
select lives_ok($$ select public.record_flip((select id from fl),
  pg_temp.seat((select id from fl), '00000000-0000-0000-0000-00000000000b'),
  pg_temp.seat((select id from fl), '00000000-0000-0000-0000-00000000000c'), 500,
  pg_temp.seat((select id from fl), '00000000-0000-0000-0000-00000000000c')) $$, 'a player records their flip');
select throws_ok($$ select public.record_flip((select id from fl),
  pg_temp.seat((select id from fl), '00000000-0000-0000-0000-00000000000b'),
  pg_temp.seat((select id from fl), '00000000-0000-0000-0000-00000000000c'), 500,
  pg_temp.seat((select id from fl), '00000000-0000-0000-0000-00000000000a')) $$, 'P0001', 'invalid_flip',
  'the winner must be one of the two flip players');

-- Bob leaves the flips session; his flip stays.
select lives_ok($$ select public.leave_session((select id from fl)) $$, 'a player can leave a flips session');
select throws_ok($$ select public.leave_session((select id from fl)) $$, 'P0001', 'not_in_session', 'leaving twice says so');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.leave_session((select id from poker)) $$, 'P0001', 'wrong_game',
  'poker players leave by cashing out, not by leaving');

-- Carol (host) ends the flips session any time; only flips results are saved.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select lives_ok($$ select public.end_session((select id from fl)) $$, 'a flips session can end without cash-outs');
reset role;
select is((select array_agg(game_kind || ':' || result_cents order by result_cents) from public.session_results where session_id = (select id from fl)),
  array['flips:-500', 'flips:500'], 'Bob -5 and Carol +5 in flips');
select is((select count(*)::int from public.flips where session_id = (select id from fl)), 1, 'the flip stayed after Bob left');

select * from finish();
rollback;
