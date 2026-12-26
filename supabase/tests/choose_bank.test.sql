-- Choosing who holds the bank, and handing it over once the money arrives.
begin;
create extension if not exists pgtap with schema extensions;

select plan(48);

insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-00000000000' || x)::uuid, x || '@test.local' from unnest(array['a','b','c','d']) x;
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 'ABC234');
insert into public.group_members (group_id, user_id, role)
  select '10000000-0000-0000-0000-000000000001', id, case when username = 'alice' then 'owner' else 'member' end from public.profiles;

create function pg_temp.uid(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || p)::uuid $$;
create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.sid() returns uuid language sql security definer as $$ select id from public.sessions limit 1 $$;
create function pg_temp.seat(p text) returns uuid language sql security definer as $$
  select id from public.session_players where user_id = pg_temp.uid(p) $$;
-- A player's buy-ins, oldest amount first: their ids, and one line saying where each stands.
create function pg_temp.bi(p text, p_cents bigint) returns uuid language sql security definer as $$
  select id from public.buy_ins where player_id = pg_temp.seat(p) and amount_cents = p_cents $$;
create function pg_temp.stands(p text, p_cents bigint) returns text language sql security definer as $$
  select concat_ws(' ', p.paid_by, p.via, case when p.bounced then 'bounced' end, case when b.approved then 'approved' else 'waiting' end)
    from public.buy_ins b join public.buy_in_payments p on p.buy_in_id = b.id where b.id = pg_temp.bi($1, $2) $$;
create function pg_temp.sees(p text) returns boolean language sql as $$
  select exists (select 1 from public.payment_accounts where user_id = pg_temp.uid(p)) $$;

-- Everyone has a Venmo. Alice hosts (cash and app only) without playing, Bob co-hosts.
select pg_temp.act_as('a'); select public.set_payment_accounts('alice-example', null);
select pg_temp.act_as('b'); select public.set_payment_accounts('bob-example', null);
select pg_temp.act_as('c'); select public.set_payment_accounts('carol-example', null);
-- Alice hosts without playing, and Bob holds the bank. He isn't a co-host.
select pg_temp.act_as('a');
select throws_ok($$ select public.start_session('10000000-0000-0000-0000-000000000001', p_money_mode => 'settle', p_bank => pg_temp.uid('b')) $$, 'P0001', 'invalid_user', 'settling up has no bank');
select throws_ok($$ select public.start_session('10000000-0000-0000-0000-000000000001', p_bank => gen_random_uuid()) $$, 'P0001', 'invalid_user', 'the bank is in the group');
select is((select bank_id from public.start_session('10000000-0000-0000-0000-000000000001', p_settings => '{"payments": ["cash", "app", "owed"]}', p_playing => false, p_bank => pg_temp.uid('b'))),
  pg_temp.uid('b'), 'Bob is the bank');
select pg_temp.act_as('b'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('c'); select public.join_session(pg_temp.sid());
select ok(pg_temp.sees('b'), 'a player sees how to pay the bank');
select ok(not pg_temp.sees('a'), 'and not the host, who takes no money');
select pg_temp.act_as('d'); select public.join_session(pg_temp.sid());

-- Buy-ins go to Bob.
select pg_temp.act_as('c');
select public.add_buy_in(pg_temp.seat('c'), 5000, p_paid_by => 'app', p_via => 'venmo');
select throws_ok($$ select public.change_bank(pg_temp.sid(), pg_temp.uid('d')) $$, 'P0001', 'not_allowed', 'a player cannot move the bank');
select pg_temp.act_as('a');
select throws_ok($$ select public.confirm_buy_ins(array[pg_temp.bi('c', 5000)], true) $$, 'P0001', 'not_allowed', 'the host cannot see Bob''s Venmo');
select public.add_buy_in(pg_temp.seat('d'), 4000, p_paid_by => 'cash');
select is(pg_temp.stands('d', 4000), 'cash approved', 'the host still runs the table');
select pg_temp.act_as('b');
select lives_ok($$ select public.confirm_buy_ins(array[pg_temp.bi('c', 5000)], true) $$, 'the bank confirms it');
select public.add_buy_in(pg_temp.seat('b'), 3000, p_paid_by => 'app');
select is(pg_temp.stands('b', 3000), 'app waiting', 'the bank''s own number waits');
select throws_ok($$ select public.confirm_buy_ins(array[pg_temp.bi('b', 3000)], true) $$, 'P0001', 'own_numbers', 'and they cannot approve it');
select pg_temp.act_as('a');
select is(public.approve_buy_ins(pg_temp.seat('b')), 1, 'the host does');

-- Credit is Bob's to give.
select throws_ok($$ select public.add_buy_in(pg_temp.seat('d'), 1000, p_paid_by => 'owed') $$, 'P0001', 'over_credit_limit', 'the host cannot lend Bob''s money');
select pg_temp.act_as('b');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('d'), 1000, p_paid_by => 'owed') $$, 'the bank can');

-- Bob hands the bank to Carol.
select throws_ok($$ select public.change_bank(pg_temp.sid(), pg_temp.uid('b')) $$, 'P0001', 'invalid_user', 'they are the bank already');
select throws_ok($$ select public.change_bank(pg_temp.sid(), pg_temp.uid('c'), 100, 'cheque') $$, 'P0001', 'invalid_amount', 'only the ways we know');
select throws_ok($$ select public.change_bank(pg_temp.sid(), pg_temp.uid('c'), 12000, 'venmo', true) $$, 'P0001', 'not_allowed', 'only the host gives away the host');
select lives_ok($$ select public.change_bank(pg_temp.sid(), pg_temp.uid('c'), 12000, 'venmo') $$, 'Bob sends Carol the money');
select throws_ok($$ select public.change_bank(pg_temp.sid(), pg_temp.uid('d'), 12000, 'venmo') $$, 'P0001', 'bank_changing', 'one at a time');
select is((select bank_id from public.sessions), pg_temp.uid('b'), 'he is still the bank');
create function pg_temp.change() returns uuid language sql security definer as $$ select id from public.bank_changes where status <> 'done' limit 1 $$;
select throws_ok($$ select public.answer_bank_change(pg_temp.change(), 'done') $$, 'P0001', 'not_found', 'he cannot answer for her');
select pg_temp.act_as('d');
select is((select count(*) from public.bank_changes), 0::bigint, 'the others do not see it');
select pg_temp.act_as('c');
select ok(pg_temp.sees('b'), 'she sees who is sending it');
select lives_ok($$ select public.answer_bank_change(pg_temp.change(), 'not_arrived') $$, 'it is not there yet');
select is((select status from public.bank_changes), 'not_arrived', 'so it keeps waiting');
select public.add_buy_in(pg_temp.seat('c'), 700, p_paid_by => 'app', p_via => 'zelle');
select throws_ok($$ select public.answer_bank_change(pg_temp.change(), 'done') $$, 'P0001', 'payments_not_confirmed', 'a payment to Bob has to be answered first');
select pg_temp.act_as('b');
select public.confirm_buy_ins(array[pg_temp.bi('c', 700)], true);
select pg_temp.act_as('c');
select lives_ok($$ select public.answer_bank_change(pg_temp.change(), 'declined') $$, 'she would rather not');
select is((select bank_id from public.sessions), pg_temp.uid('b'), 'Bob keeps it');
select pg_temp.act_as('b');
select lives_ok($$ select public.change_bank(pg_temp.sid(), pg_temp.uid('c'), 12700, 'cash') $$, 'he asks again');
select pg_temp.act_as('c');
select throws_ok($$ select public.cancel_bank_change(pg_temp.change()) $$, 'P0001', 'not_allowed', 'only their side calls it off');
select lives_ok($$ select public.answer_bank_change(pg_temp.change(), 'done') $$, 'this time it arrived');
select is((select bank_id from public.sessions), pg_temp.uid('c'), 'Carol is the bank');
select pg_temp.act_as('b');
select throws_ok($$ select public.approve_buy_ins(pg_temp.seat('d')) $$, 'P0001', 'not_allowed', 'Bob no longer runs anything');

-- The host hands over, and the bank stays put.
select pg_temp.act_as('a');
select public.set_cohost(pg_temp.sid(), pg_temp.uid('d'), true);
select public.transfer_session_owner(pg_temp.sid(), pg_temp.uid('d'));
select is((select bank_id from public.sessions), pg_temp.uid('c'), 'the bank does not follow the host');
select pg_temp.act_as('d');

-- Cancelling, and ending.
select public.change_bank(pg_temp.sid(), pg_temp.uid('d'), 12700, 'cash');
select public.set_cash_outs(pg_temp.sid(), jsonb_build_array(
  jsonb_build_object('player', pg_temp.seat('b'), 'cents', 0),
  jsonb_build_object('player', pg_temp.seat('c'), 'cents', 13700),
  jsonb_build_object('player', pg_temp.seat('d'), 'cents', 0)));
select throws_ok($$ select public.end_session(pg_temp.sid()) $$, 'P0001', 'bank_changing', 'the game waits for the bank');
select lives_ok($$ select public.cancel_bank_change(pg_temp.change()) $$, 'the host calls it off');
select lives_ok($$ select public.end_session(pg_temp.sid()) $$, 'and it ends');
select set_config('role', 'postgres', true);
select is((select host_id from public.debts), pg_temp.uid('c'), 'the credit is owed to whoever was the bank at the end');
select is((select count(*) from public.debts), 1::bigint, 'and that is all');

-- With nothing bought in there is nothing to send. The host can go with it.
select pg_temp.act_as('a');
select id as s2 from public.start_session('10000000-0000-0000-0000-000000000001') \gset
select pg_temp.act_as('b'); select public.join_session(:'s2');
select pg_temp.act_as('a');
select public.change_bank(:'s2', pg_temp.uid('b'), p_make_host => true);
select is((select array[owner_id, bank_id] from public.sessions where id = :'s2'), array[pg_temp.uid('b'), pg_temp.uid('b')], 'Bob is the bank and the host at once');
select pg_temp.act_as('b');
select public.add_buy_in((select id from public.session_players where session_id = :'s2' and user_id = pg_temp.uid('b')), 2000, p_paid_by => 'app');
-- Payouts only go the ways the session takes money.
select public.set_cash_out((select id from public.session_players where session_id = :'s2' and user_id = pg_temp.uid('b')), 2000);
select public.set_session_payments(:'s2', array['app']);
create function pg_temp.pay(p_app bigint) returns void language sql as $$
  select public.set_cash_out_paid((select id from public.session_players where user_id = pg_temp.uid('b') and cash_out_cents = 2000), p_app) $$;
select throws_ok($$ select pg_temp.pay(0) $$, 'P0001', 'payment_not_accepted', 'no cash where only apps are taken');
select throws_ok($$ select pg_temp.pay(1500) $$, 'P0001', 'payment_not_accepted', 'not even part of it');
select lives_ok($$ select pg_temp.pay(2000) $$, 'all by app is fine');
select public.set_session_payments(:'s2', array['cash']);
select throws_ok($$ select pg_temp.pay(2000) $$, 'P0001', 'payment_not_accepted', 'and no app where only cash is');
select public.transfer_session_owner(:'s2', pg_temp.uid('a'));
select is((select bank_id from public.sessions where id = :'s2'), pg_temp.uid('b'), 'and stays the bank after giving the host back');

-- A host who was the bank all along keeps it too.
select public.change_bank(:'s2', pg_temp.uid('a'), 2000, 'cash');
select pg_temp.act_as('a');
select public.answer_bank_change(pg_temp.change(), 'done');
select is((select bank_id from public.sessions where id = :'s2'), pg_temp.uid('a'), 'handed back to Alice');


-- Everyone at the table can read who took over, from whom.
select pg_temp.act_as('b');
select results_eq($$ select kind, from_name, to_name, edited_by_name from public.poker_edits where session_id = (select id from public.sessions where status = 'live') order by kind, to_name $$,
  $$ values ('bank_changed', 'Bob', 'Alice', 'Alice'), ('bank_changed', 'Alice', 'Bob', 'Alice'), ('host_changed', 'Bob', 'Alice', 'Bob'), ('host_changed', 'Alice', 'Bob', 'Alice') $$,
  'the history has every change of bank and host');
select is((select count(*)::int from public.poker_edits where kind = 'bank_changed' and to_name = 'Dave'), 0, 'and not one that was called off');

select * from finish();
rollback;
