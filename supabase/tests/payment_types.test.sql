-- Which ways of paying a session accepts, and how cash-outs were paid out.
begin;
create extension if not exists pgtap with schema extensions;

select plan(27);

insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-00000000000' || x)::uuid, x || '@test.local' from unnest(array['a','b','c','d']) x;
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 'ABC234');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member');

create function pg_temp.uid(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || p)::uuid $$;
create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.sid() returns uuid language sql security definer as $$ select id from public.sessions $$;
create function pg_temp.seat(p text) returns uuid language sql security definer as $$
  select id from public.session_players where user_id = pg_temp.uid(p) $$;


select ok(private.valid_settings_poker_cash('{"payments": ["cash"]}'), 'payments alone is a custom game');
select ok(private.valid_settings_poker_cash('{"payments": ["cash", "owed"], "variant": "NLH", "smallBlindCents": 10, "bigBlindCents": 20}'), 'payments with stakes');
select ok(not private.valid_settings_poker_cash('{"payments": []}'), 'at least one has to be accepted');
select ok(not private.valid_settings_poker_cash('{"payments": ["iou"]}'), 'only the ones there are');

select pg_temp.act_as('a');
select public.start_session('10000000-0000-0000-0000-000000000001', p_settings => '{"payments": ["cash", "owed"]}', p_playing => false);
select public.set_credit_limit('10000000-0000-0000-0000-000000000001', 100000, pg_temp.uid('c'));
select pg_temp.act_as('b'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('c'); select public.join_session(pg_temp.sid());
select throws_ok($$ select public.add_buy_in(pg_temp.seat('c'), 2000, p_paid_by => 'app') $$, 'P0001', 'payment_not_accepted', 'a buy-in by app is refused');
select is((select count(*)::int from public.buy_ins), 0, 'and leaves nothing behind');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('c'), 2000, p_paid_by => 'owed') $$, 'one on credit is fine');
select pg_temp.act_as('a');
select lives_ok($$ select public.set_buy_in_paid_by((select id from public.buy_ins), 'app') $$, 'a debt can be settled any way');
select public.approve_buy_ins(pg_temp.seat('c'));

select throws_ok($$ select public.set_cash_out_paid(pg_temp.seat('c'), 0) $$, 'P0001', 'no_cash_out', 'nothing to pay out yet');
select public.set_cash_out(pg_temp.seat('c'), 5000);
select throws_ok($$ select public.set_cash_out_paid(pg_temp.seat('c'), 5001) $$, 'P0001', 'invalid_amount', 'not more than the cash-out');
select throws_ok($$ select public.set_cash_out_paid(pg_temp.seat('c'), 5000) $$, 'P0001', 'payment_not_accepted', 'and not by app where that is not taken');
select public.set_session_payments(pg_temp.sid(), '{cash,app,owed}');
select lives_ok($$ select public.set_cash_out_paid(pg_temp.seat('c'), 5000) $$, 'the host marks it paid by app');
select pg_temp.act_as('c');
select is((select app_cents from public.cash_out_payments), 5000::bigint, 'the player sees how they were paid');
select throws_ok($$ select public.set_cash_out_paid(pg_temp.seat('c'), 0) $$, 'P0001', 'not_allowed', 'but cannot change it');
select pg_temp.act_as('b');
select is((select count(*)::int from public.cash_out_payments), 0, 'other players do not see it');
select throws_ok($$ insert into public.cash_out_payments (player_id, session_id, app_cents) values (pg_temp.seat('c'), pg_temp.sid(), 0) $$, '42501', null, 'or write to the table');
select pg_temp.act_as('a');
select lives_ok($$ select public.set_cash_out_paid(pg_temp.seat('c'), null) $$, 'the host can unmark it');
select is((select count(*)::int from public.cash_out_payments), 0, 'and it is gone');


-- Changing the cash-out clears how it was paid.
select public.set_cash_out_paid(pg_temp.seat('c'), 5000);
select public.set_cash_out(pg_temp.seat('c'), 5000);
select is((select count(*)::int from public.cash_out_payments), 1, 'saving the same cash-out keeps the mark');
select public.set_cash_out(pg_temp.seat('c'), 6000);
select is((select count(*)::int from public.cash_out_payments), 0, 'a different one clears it');

-- The host changes what's accepted mid-game, and nobody else does.
select public.set_cohost(pg_temp.sid(), pg_temp.uid('b'), true);
select pg_temp.act_as('b');
select throws_ok($$ select public.set_session_payments(pg_temp.sid(), '{cash,app,owed}') $$, 'P0001', 'not_allowed', 'a co-host cannot');
select pg_temp.act_as('a');
select throws_ok($$ select public.set_session_payments(pg_temp.sid(), '{}') $$, 'P0001', 'invalid_settings', 'something has to be accepted');
select throws_ok($$ select public.set_session_payments(pg_temp.sid(), null) $$, 'P0001', 'invalid_settings', 'and it has to be a list');
select lives_ok($$ select public.set_session_payments(pg_temp.sid(), '{app}') $$, 'the host can');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('b'), 1000, p_paid_by => 'app') $$, 'and it counts from then on');

-- Credit is off unless the host turned it on.
reset role;
update public.sessions set settings = '{}' where id = pg_temp.sid();
select pg_temp.act_as('a');
select throws_ok($$ select public.add_buy_in(pg_temp.seat('b'), 1000, p_paid_by => 'owed') $$, 'P0001', 'payment_not_accepted', 'no credit by default');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('b'), 1000, p_paid_by => 'cash') $$, 'cash is fine');

select * from finish();
rollback;
