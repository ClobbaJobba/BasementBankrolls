-- Debts that follow a player between games: tabs, payments, credit limits, who sees what.
begin;
create extension if not exists pgtap with schema extensions;

select plan(44);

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
create function pg_temp.sid() returns uuid language sql security definer as $$ select id from public.sessions order by started_at desc limit 1 $$;
create function pg_temp.seat(p text) returns uuid language sql security definer as $$
  select id from public.session_players where session_id = pg_temp.sid() and user_id = pg_temp.uid(p) $$;
create function pg_temp.owes(p text) returns bigint language sql as $$
  select coalesce(sum(left_cents), 0)::bigint from public.list_debts() where debtor_user = pg_temp.uid(p) $$;
create function pg_temp.debt(p text) returns uuid language sql as $$
  select id from public.list_debts() where debtor_user = pg_temp.uid(p) order by ended_at limit 1 $$;
-- A bank night hosted by Alice, with Bob co-hosting and Carol playing. Nights are a day apart.
create function pg_temp.night(p_days int) returns void language plpgsql as $$
begin
  perform pg_temp.act_as('a');
  perform public.start_session('10000000-0000-0000-0000-000000000001', p_settings => '{"payments": ["cash", "owed"]}', p_playing => false);
  perform pg_temp.act_as('b'); perform public.join_session((select max(id::text)::uuid from public.sessions where status = 'live'));
  perform pg_temp.act_as('c'); perform public.join_session((select max(id::text)::uuid from public.sessions where status = 'live'));
  perform set_config('role', 'postgres', true);
  update public.sessions set started_at = now() + make_interval(days => p_days) where status = 'live';
  perform pg_temp.act_as('a');
end;
$$;

-- Credit limits start at zero.
select pg_temp.night(1);
select pg_temp.act_as('c');
select throws_ok($$ select public.add_buy_in(pg_temp.seat('c'), 2000, p_paid_by => 'owed') $$, 'P0001', 'over_credit_limit', 'no credit until the host gives some');
select throws_ok($$ select public.set_credit_limit('10000000-0000-0000-0000-000000000001', 5000, pg_temp.uid('c')) $$, 'P0001', 'not_allowed', 'not by yourself');
select pg_temp.act_as('d');
select throws_ok($$ select public.set_credit_limit('10000000-0000-0000-0000-000000000001', 5000, pg_temp.uid('c')) $$, 'P0001', 'not_allowed', 'or by an outsider');
select pg_temp.act_as('a');
select lives_ok($$ select public.set_credit_limit('10000000-0000-0000-0000-000000000001', 5000, pg_temp.uid('c')) $$, 'the host sets a limit');
select pg_temp.act_as('b');
select is((select count(*)::int from public.credit_limits), 0, 'nobody else sees it');
select pg_temp.act_as('c');
select is((select limit_cents from public.credit_limits), 5000::bigint, 'the player does');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('c'), 4000, p_paid_by => 'owed') $$, 'and can use it');
select throws_ok($$ select public.add_buy_in(pg_temp.seat('c'), 2000, p_paid_by => 'owed') $$, 'P0001', 'over_credit_limit', 'but not go over');
select pg_temp.act_as('a');
select public.approve_buy_ins(pg_temp.seat('c'));
select public.set_cohost(pg_temp.sid(), pg_temp.uid('b'), true);
select pg_temp.act_as('b');
select throws_ok($$ select public.add_buy_in(pg_temp.seat('c'), 2000, p_paid_by => 'owed') $$, 'P0001', 'over_credit_limit', 'a co-host cannot take them over it');
select pg_temp.act_as('a');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('c'), 2000, p_paid_by => 'owed') $$, 'the host can');

-- The night ends: she owes 60, cashes out 20, so 40 stays on the tab.
select public.add_buy_in(pg_temp.seat('b'), 2000, p_paid_by => 'cash');
select public.set_cash_out(pg_temp.seat('c'), 2000);
select public.set_cash_out(pg_temp.seat('b'), 6000);
select is(pg_temp.owes('c'), 0::bigint, 'nothing on the tab during the night');
select public.end_session(pg_temp.sid());
select is(pg_temp.owes('c'), 4000::bigint, 'the rest becomes a debt');
select results_eq($$ select result_cents from public.session_results order by 1 $$, $$ values (-4000::bigint), (4000) $$, 'results are untouched');
select pg_temp.act_as('c');
select is(pg_temp.owes('c'), 4000::bigint, 'she sees it');
select ok((select mine and not can_close from public.list_debts()), 'as hers, not hers to close');
select throws_ok($$ update public.debts set amount_cents = 0 $$, '42501', null, 'and she cannot write to the table');
select pg_temp.act_as('b');
select is(pg_temp.owes('c'), 4000::bigint, 'the co-host sees a night they helped run');
select throws_ok($$ select public.pay_debt(pg_temp.debt('c'), 100, 'cash') $$, 'P0001', 'not_allowed', 'but cannot record a payment');
select pg_temp.act_as('d');
select is((select count(*)::int from public.list_debts()) + (select count(*)::int from public.debts), 0, 'nobody else does');

-- Fixing a number after the night changes the debt.
select pg_temp.act_as('a');
select public.set_buy_in_paid_by((select id from public.buy_ins where player_id = pg_temp.seat('c') and amount_cents = 2000), 'cash');
select is(pg_temp.owes('c'), 2000::bigint, 'marking a buy-in paid later lowers it');
select public.set_buy_in_paid_by((select id from public.buy_ins where player_id = pg_temp.seat('c') and amount_cents = 2000), 'owed');
select is(pg_temp.owes('c'), 4000::bigint, 'and back');

-- The next night: credit left counts it, and it can come off a payout.
select pg_temp.night(2);
select pg_temp.act_as('c');
select results_eq($$ select limit_cents, past_cents from public.session_tabs(pg_temp.sid()) $$, $$ values (5000::bigint, 4000::bigint) $$, 'she sees her own credit at the table');
select throws_ok($$ select public.add_buy_in(pg_temp.seat('c'), 2000, p_paid_by => 'owed') $$, 'P0001', 'over_credit_limit', 'an old debt uses up credit');
select public.add_buy_in(pg_temp.seat('c'), 1000, p_paid_by => 'owed');
select pg_temp.act_as('a');
select public.approve_buy_ins(pg_temp.seat('c'));
select is((select count(*)::int from public.session_tabs(pg_temp.sid())), 2, 'the host sees everyone''s');
select public.set_cash_out(pg_temp.seat('c'), 3000);
select throws_ok($$ select public.take_from_payout(pg_temp.seat('c'), 2500) $$, 'P0001', 'invalid_amount', 'no more than the 20 she is due');
select lives_ok($$ select public.take_from_payout(pg_temp.seat('c'), 1500) $$, 'some of it goes to the old debt');
select is(pg_temp.owes('c'), 2500::bigint, 'which goes down');
select is((select taken_cents from public.session_tabs(pg_temp.sid()) where player_id = pg_temp.seat('c')), 1500::bigint, 'and the table knows');
select public.set_cash_out(pg_temp.seat('c'), 0);
select is(pg_temp.owes('c'), 4000::bigint, 'changing the cash-out puts it back');
select public.set_cash_out(pg_temp.seat('b'), 1000);
select public.end_session(pg_temp.sid());
reset role;
update public.sessions set ended_at = started_at;  -- one transaction, so they'd all end at once
select pg_temp.act_as('a');
select is(pg_temp.owes('c'), 5000::bigint, 'two nights on one tab');

-- Paying it back
select pg_temp.act_as('c');
select throws_ok($$ select public.pay_debt(pg_temp.debt('c'), 5001, 'cash') $$, 'P0001', 'invalid_amount', 'not more than she owes');
select throws_ok($$ select public.pay_debt(pg_temp.debt('c'), 5000, 'forgiven') $$, 'P0001', 'not_allowed', 'she cannot forgive it herself');
select lives_ok($$ select public.pay_debt(pg_temp.debt('c'), 4500, 'app') $$, 'she says she paid 45');
select is(pg_temp.owes('c'), 5000::bigint, 'which waits for a yes');
select throws_ok($$ select public.pay_debt(pg_temp.debt('c'), 1000, 'app') $$, 'P0001', 'invalid_amount', 'and counts against what she can mark');
select throws_ok($$ select public.answer_debt_payment((select payments -> 0 ->> 'batch' from public.list_debts() limit 1)::uuid, true) $$, 'P0001', 'not_found', 'she cannot say yes herself');
select pg_temp.act_as('a');
select lives_ok($$ select public.answer_debt_payment((select payments -> 0 ->> 'batch' from public.list_debts() limit 1)::uuid, true) $$, 'the host says yes');
select results_eq($$ select left_cents from public.list_debts() order by ended_at $$, $$ values (0::bigint), (500) $$, 'oldest night first');
select lives_ok($$ select public.remind_debt(id) from public.list_debts() where left_cents > 0 $$, 'the host sends a reminder');
select lives_ok($$ select public.pay_debt(pg_temp.debt('c'), 500, 'forgiven') $$, 'and forgives the rest');
select is(pg_temp.owes('c'), 0::bigint, 'all square');

-- A settle-up night: debts between players.
select public.start_session('10000000-0000-0000-0000-000000000001', p_money_mode => 'settle', p_playing => false);
reset role;
update public.sessions set started_at = now() + interval '3 days' where status = 'live';
select pg_temp.act_as('b'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('c'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('a');
select public.add_buy_in(pg_temp.seat('b'), 2000);
select public.add_buy_in(pg_temp.seat('c'), 2000);
select public.set_cash_out(pg_temp.seat('b'), 3000);
select public.set_cash_out(pg_temp.seat('c'), 1000);
select public.end_session(pg_temp.sid());
select pg_temp.act_as('b');
select results_eq($$ select debtor_name, creditor_name, left_cents, can_close from public.list_debts() where kind = 'settle' $$,
  $$ values ('Carol', 'Bob', 1000::bigint, true) $$, 'the winner is owed, and can say when it is paid');
select pg_temp.act_as('c');
select public.pay_debt((select id from public.list_debts() where kind = 'settle'), 1000, 'cash');
select pg_temp.act_as('a');
select lives_ok($$ select public.answer_debt_payment((select payments -> 0 ->> 'batch' from public.list_debts() where kind = 'settle')::uuid, true) $$, 'the host can close it too');
select is(pg_temp.owes('c'), 0::bigint, 'paid');

select * from finish();
rollback;
