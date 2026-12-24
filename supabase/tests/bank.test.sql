-- The bank: how buy-ins were paid, the starting cash, edit history, closing with a difference.
begin;
create extension if not exists pgtap with schema extensions;

select plan(35);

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

select pg_temp.act_as('a');
select public.start_session('10000000-0000-0000-0000-000000000001', p_settings => '{"payments": ["cash", "app", "owed"]}', p_playing => false);
select public.set_credit_limit('10000000-0000-0000-0000-000000000001', 100000, pg_temp.uid('c'));
select pg_temp.act_as('b'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('c'); select public.join_session(pg_temp.sid());

-- How a buy-in was paid
select lives_ok($$ select public.add_buy_in(pg_temp.seat('c'), 2000, p_paid_by => 'owed') $$, 'a player marks a buy-in as owed');
select throws_ok($$ select public.add_buy_in(pg_temp.seat('c'), 2000, p_paid_by => 'iou') $$, 'P0001', 'invalid_paid_by', 'only cash, app or owed');
select is((select paid_by from public.buy_in_payments), 'owed', 'they see their own');
select pg_temp.act_as('b');
select is((select count(*)::int from public.buy_in_payments), 0, 'other players do not');
select throws_ok($$ select public.set_buy_in_paid_by((select id from public.buy_ins), 'cash') $$, 'P0001', 'not_allowed', 'or change it');
select pg_temp.act_as('a');
select is((select count(*)::int from public.buy_in_payments), 1, 'the host does');
select public.approve_buy_ins(pg_temp.seat('c'));
select lives_ok($$ select public.set_buy_in_paid_by((select id from public.buy_ins), 'cash') $$, 'the host marks it paid in cash');
select pg_temp.act_as('c');
select throws_ok($$ select public.set_buy_in_paid_by((select id from public.buy_ins), 'app') $$, 'P0001', 'already_approved', 'the player cannot change it once approved');
select is((select paid_by from public.buy_in_payments), 'cash', 'it reads cash');

-- The starting cash
select throws_ok($$ select public.set_bank_float(pg_temp.sid(), 10000) $$, 'P0001', 'not_allowed', 'a player cannot set the starting cash');
select pg_temp.act_as('a');
select throws_ok($$ select public.set_bank_float(pg_temp.sid(), -1) $$, 'P0001', 'invalid_amount', 'it cannot be negative');
select lives_ok($$ select public.set_bank_float(pg_temp.sid(), 10000) $$, 'the host sets it');
select lives_ok($$ select public.set_bank_float(pg_temp.sid(), 12000) $$, 'and corrects it');
select is((select float_cents from public.session_banks), 12000::bigint, 'the host sees it');
select pg_temp.act_as('c');
select is((select count(*)::int from public.session_banks), 0, 'players do not');
select pg_temp.act_as('a');
select public.set_cohost(pg_temp.sid(), pg_temp.uid('b'), true);
select pg_temp.act_as('b');
select is((select count(*)::int from public.session_banks), 1, 'a co-host does');
select is((select count(*)::int from public.buy_in_payments), 1, 'and sees how buy-ins were paid');

-- History
select public.add_buy_in(pg_temp.seat('c'), 500);
select public.remove_buy_in((select id from public.buy_ins where amount_cents = 500));
select public.set_cash_out(pg_temp.seat('c'), 1500);
select is((select count(*)::int from public.poker_edits), 1, 'a first cash-out is not a change');
select public.set_cash_out(pg_temp.seat('c'), 1500);
select is((select count(*)::int from public.poker_edits), 1, 'nor is the same amount again');
select public.set_cash_out(pg_temp.seat('c'), 1800);
select pg_temp.act_as('c');
select results_eq($$ select kind, old_cents, new_cents, edited_by_name from public.poker_edits order by kind $$,
  $$ values ('buy_in_removed', 500::bigint, null::bigint, 'Bob'), ('cash_out_changed', 1500::bigint, 1800::bigint, 'Bob') $$,
  'everyone in the group reads what changed and who changed it');
select pg_temp.act_as('d');
select is((select count(*)::int from public.poker_edits), 0, 'nobody outside it does');

-- Closing the table
select pg_temp.act_as('c');
select throws_ok($$ select public.set_cash_outs(pg_temp.sid(), '[]') $$, 'P0001', 'not_allowed', 'a player cannot close the table');
select pg_temp.act_as('a');
select public.add_buy_in(pg_temp.seat('b'), 2000, p_paid_by => 'cash');
select throws_ok($$ select public.set_cash_outs(pg_temp.sid(), jsonb_build_array(
    jsonb_build_object('player', pg_temp.seat('b'), 'cents', 2100), jsonb_build_object('player', pg_temp.seat('c'), 'cents', -5))) $$,
  'P0001', 'invalid_amount', 'one bad number');
select is((select cash_out_cents from public.session_players where id = pg_temp.seat('b')), null, 'saves none of them');
select throws_ok($$ select public.set_cash_outs(pg_temp.sid(), jsonb_build_array(jsonb_build_object('player', gen_random_uuid(), 'cents', 1))) $$,
  'P0001', 'not_in_session', 'only seats in this session');
select lives_ok($$ select public.set_cash_outs(pg_temp.sid(), jsonb_build_array(
    jsonb_build_object('player', pg_temp.seat('b'), 'cents', 2100), jsonb_build_object('player', pg_temp.seat('c'), 'cents', 1700))) $$,
  'the host enters everyone at once');
select ok((select bool_and(cash_out_approved) from public.session_players), 'already approved');

-- Ending with a difference
select throws_ok($$ select public.end_session(pg_temp.sid()) $$, 'P0001', 'ledger_mismatch', 'a difference still stops it at first');
select is((select count(*)::int from public.poker_edits where kind = 'ended_with_difference'), 0, 'with nothing written down');
select lives_ok($$ select public.end_session(pg_temp.sid(), true) $$, 'the host can end it anyway');
select is((select new_cents from public.poker_edits where kind = 'ended_with_difference'), -200::bigint, 'and the difference is recorded');
select results_eq($$ select result_cents from public.session_results order by result_cents $$, $$ values (-300::bigint), (100::bigint) $$,
  'nobody''s result changes');
select pg_temp.act_as('b');
select is((select count(*)::int from public.session_banks), 0, 'a co-host stops seeing the bank once it has ended');
select pg_temp.act_as('a');
select is((select count(*)::int from public.session_banks), 1, 'the host still does');
select throws_ok($$ select public.set_cash_outs(pg_temp.sid(), '[]') $$, 'P0001', 'session_ended', 'and the table is closed');

select * from finish();
rollback;
