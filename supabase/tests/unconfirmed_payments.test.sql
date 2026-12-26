-- Buy-ins paid by Venmo or Zelle: counted at once, confirmed by the host, owed if they never arrive.
begin;
create extension if not exists pgtap with schema extensions;

select plan(33);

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
select ok(not pg_temp.sees('a'), 'no game yet, so no');
select pg_temp.act_as('a');
select public.start_session('10000000-0000-0000-0000-000000000001', p_settings => '{"payments": ["cash", "app"]}', p_playing => false);
select pg_temp.act_as('b'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('c'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('d'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('a'); select public.set_cohost(pg_temp.sid(), pg_temp.uid('b'), true);

-- Who sees whose Venmo.
select ok(not pg_temp.sees('c'), 'the host has no need to until they buy in');
select pg_temp.act_as('c');
select ok(pg_temp.sees('a'), 'a player sees how to pay the host');
select ok(not pg_temp.sees('b'), 'but not another player');

-- Paying.
select lives_ok($$ select public.add_buy_in(pg_temp.seat('c'), 5000, p_paid_by => 'app', p_via => 'venmo') $$, 'Carol pays by Venmo');
select is(pg_temp.stands('c', 5000), 'app venmo waiting', 'it is there, unconfirmed');
select throws_ok($$ select public.add_buy_in(pg_temp.seat('c'), 100, p_paid_by => 'cash', p_via => 'venmo') $$, 'P0001', 'invalid_paid_by', 'cash has no app');
select throws_ok($$ select public.add_buy_in(pg_temp.seat('c'), 100, p_paid_by => 'app', p_via => 'cheque') $$, 'P0001', 'invalid_paid_by', 'only the apps we know');
select throws_ok($$ select public.confirm_buy_ins(array[pg_temp.bi('c', 5000)], true) $$, 'P0001', 'not_allowed', 'she cannot confirm it herself');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('c'), 2000, p_paid_by => 'cash') $$, 'a cash rebuy');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('c'), 3000, p_paid_by => 'app', p_via => 'zelle') $$, 'and one by Zelle');

-- A co-host can't see the host's Venmo account.
select pg_temp.act_as('b');
select throws_ok($$ select public.confirm_buy_ins(array[pg_temp.bi('c', 5000)], true) $$, 'P0001', 'not_allowed', 'a co-host cannot confirm it');
select is(public.approve_buy_ins(pg_temp.seat('c')), 1, 'approving hers only covers the cash');
select is(pg_temp.stands('c', 5000), 'app venmo waiting', 'Venmo still waits');
select public.add_buy_in(pg_temp.seat('d'), 4000, p_paid_by => 'app');
select is(pg_temp.stands('d', 4000), 'app waiting', 'one they add by app waits for the host');
select public.add_buy_in(pg_temp.seat('d'), 1000, p_paid_by => 'cash');
select is(pg_temp.stands('d', 1000), 'cash approved', 'cash does not');

-- The host answers.
select pg_temp.act_as('a');
select ok(pg_temp.sees('c'), 'the host sees how to pay out someone who bought in');
select throws_ok($$ select public.transfer_session_owner(pg_temp.sid(), pg_temp.uid('b')) $$, 'P0001', 'payments_not_confirmed', 'the host answers them before handing over');
select lives_ok($$ select public.confirm_buy_ins(array[pg_temp.bi('c', 5000), pg_temp.bi('d', 4000)], true) $$, 'both arrived');
select is(pg_temp.stands('c', 5000), 'app venmo approved', 'confirmed');
select public.set_cash_outs(pg_temp.sid(), jsonb_build_array(
  jsonb_build_object('player', pg_temp.seat('b'), 'cents', 0),
  jsonb_build_object('player', pg_temp.seat('c'), 'cents', 1000),
  jsonb_build_object('player', pg_temp.seat('d'), 'cents', 14000)));
select throws_ok($$ select public.end_session(pg_temp.sid()) $$, 'P0001', 'buy_ins_not_approved', 'the night cannot end with one unconfirmed');
select lives_ok($$ select public.confirm_buy_ins(array[pg_temp.bi('c', 3000)], false) $$, 'the Zelle never arrived');
select is(pg_temp.stands('c', 3000), 'owed zelle bounced approved', 'it counts, and she owes it, with no credit limit');
select lives_ok($$ select public.confirm_buy_ins(array[pg_temp.bi('c', 3000)], true) $$, 'answering again');
select is(pg_temp.stands('c', 3000), 'owed zelle bounced approved', 'changes nothing');
select lives_ok($$ select public.end_session(pg_temp.sid()) $$, 'now it ends');
select is((select amount_cents from public.list_debts() where debtor_user = pg_temp.uid('c')), 2000::bigint, 'what her cash-out did not cover is a debt');

-- A late payment is settled the usual way.
select lives_ok($$ select public.set_buy_in_paid_by(pg_temp.bi('c', 3000), 'app') $$, 'it turned up after all');
select is(pg_temp.stands('c', 3000), 'app approved', 'and is no longer marked as missing');
select throws_ok($$ select public.set_buy_in_paid_by(pg_temp.bi('c', 3000), 'owed') $$, 'P0001', 'payment_not_accepted', 'owing is not a way to pay in this session');

-- A week later the host has no reason to see it.
select ok(pg_temp.sees('c'), 'still there just after the game');
select set_config('role', 'postgres', true);
update public.sessions set ended_at = now() - interval '8 days', started_at = now() - interval '9 days';
select pg_temp.act_as('a');
select ok(not pg_temp.sees('c'), 'gone after a week');
select pg_temp.act_as('c');
select ok(not pg_temp.sees('a'), 'and the player lost the host''s when it ended');

select * from finish();
rollback;
