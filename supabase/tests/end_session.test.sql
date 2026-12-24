-- Task 8: ending sessions and saving results. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(21);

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
create function pg_temp.p(p_user text) returns uuid language sql as $$
  select id from public.session_players where user_id = p_user::uuid order by created_at desc limit 1;
$$;
create function pg_temp.result(p_user text, p_kind text) returns bigint language sql as $$
  select r.result_cents from public.session_results r
    join public.session_players p on p.id = r.player_id
   where p.user_id = p_user::uuid and r.game_kind = p_kind;
$$;

-- Bob starts; Alice and Carol join. Buy-ins: Bob 20, Alice 20 + 10, Carol 20 (pot 70).
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
create temp table s as select * from public.start_session('10000000-0000-0000-0000-000000000001');
grant select on s to authenticated;
select public.add_buy_in(pg_temp.p('00000000-0000-0000-0000-00000000000b'), 2000);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.join_session((select id from s));
select public.add_buy_in(pg_temp.p('00000000-0000-0000-0000-00000000000a'), 2000);
select public.add_buy_in(pg_temp.p('00000000-0000-0000-0000-00000000000a'), 1000);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.join_session((select id from s));
select public.add_buy_in(pg_temp.p('00000000-0000-0000-0000-00000000000c'), 2000);

-- Only the session owner can end it.
select throws_ok($$ select public.end_session((select id from s)) $$, 'P0001', 'not_allowed', 'a player who is not the owner cannot end the session');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.end_session((select id from s)) $$, 'P0001', 'not_allowed', 'even the group owner cannot end someone else''s session');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ select public.end_session((select id from s)) $$, 'P0001', 'not_allowed', 'non-members cannot end sessions');

-- Not everyone has cashed out yet.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.set_cash_out(pg_temp.p('00000000-0000-0000-0000-00000000000c'), 4500);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.end_session((select id from s)) $$, 'P0001', 'players_not_cashed_out', 'every player needs to cash out first');

-- Bob (the host) enters his own and Alice's; Carol's own cash-out still needs his approval.
select public.set_cash_out(pg_temp.p('00000000-0000-0000-0000-00000000000b'), 2500);
select public.set_cash_out(pg_temp.p('00000000-0000-0000-0000-00000000000a'), 100);
-- Alice and Carol entered their own buy-ins, so those need approving first.
select throws_ok($$ select public.end_session((select id from s)) $$, 'P0001', 'buy_ins_not_approved', 'every buy-in needs the host''s approval first');
select public.approve_buy_ins(pg_temp.p('00000000-0000-0000-0000-00000000000a'));
select public.approve_buy_ins(pg_temp.p('00000000-0000-0000-0000-00000000000c'));
select throws_ok($$ select public.end_session((select id from s)) $$, 'P0001', 'cash_outs_not_approved', 'every cash-out needs the host''s approval first');
select lives_ok($$ select public.approve_cash_out(pg_temp.p('00000000-0000-0000-0000-00000000000c')) $$, 'the host approves Carol''s cash-out');

-- Cash-outs that don't add up block the end, even if the host asks to confirm:
-- 45 + 25 + 1 = 71, but 70 went in.
select throws_ok($$ select public.end_session((select id from s)) $$, 'P0001', 'ledger_mismatch', 'cash-outs must match the buy-ins');
select is((select count(*)::int from public.poker_edits where kind = 'ended_with_difference'), 0, 'and nothing is recorded (ending anyway is in bank.test.sql)');
select is((select status from public.sessions where id = (select id from s)), 'live', 'a refused end leaves the session live');

-- The host fixes Alice's cash-out to 0, so 45 + 25 + 0 = 70 and the session ends.
select public.set_cash_out(pg_temp.p('00000000-0000-0000-0000-00000000000a'), 0);
select lives_ok($$ select public.end_session((select id from s)) $$, 'once everything adds up, the host can end');
select is((select status from public.sessions where id = (select id from s)), 'ended', 'the session is ended');
select isnt((select ended_at from public.sessions where id = (select id from s)), null, 'ended_at is set');
select is((select count(*)::int from public.session_players where session_id = (select id from s) and is_live), 0, 'nobody is live any more');
select throws_ok($$ select public.end_session((select id from s)) $$, 'P0001', 'session_ended', 'a session cannot end twice');

-- Results: poker is cash-out minus buy-ins. A poker session has no flips results.
select is(pg_temp.result('00000000-0000-0000-0000-00000000000b', 'poker_cash'), 500::bigint, 'Bob: 25 - 20 = +5');
select is(pg_temp.result('00000000-0000-0000-0000-00000000000a', 'poker_cash'), -3000::bigint, 'Alice: 0 - 30 = -30');
select is(pg_temp.result('00000000-0000-0000-0000-00000000000c', 'poker_cash'), 2500::bigint, 'Carol: 45 - 20 = +25');
select is((select count(*)::int from public.session_results where game_kind = 'flips'), 0, 'a poker session saves no flips results');

-- The host can still fix numbers after the end; results update. Players can't edit any more.
select public.set_cash_out(pg_temp.p('00000000-0000-0000-0000-00000000000a'), 100);
select is(pg_temp.result('00000000-0000-0000-0000-00000000000a', 'poker_cash'), -2900::bigint, 'editing an ended session recomputes results');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.add_buy_in(pg_temp.p('00000000-0000-0000-0000-00000000000c'), 100) $$, 'P0001', 'session_ended', 'players cannot edit an ended session');

select * from finish();
rollback;
