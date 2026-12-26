-- Venmo and Zelle on an account: saving them, and exactly who can see them.
begin;
create extension if not exists pgtap with schema extensions;

select plan(24);

insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-00000000000' || x)::uuid, x || '@test.local' from unnest(array['a','b','c','d']) x;
insert into public.profiles (id, username, display_name, visibility) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice', 'public'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob', 'public'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol', 'public'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave', 'public');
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
create function pg_temp.sees(p text) returns boolean language sql as $$
  select exists (select 1 from public.payment_accounts where user_id = pg_temp.uid(p)) $$;

-- Saving.
select pg_temp.act_as('b');
select lives_ok($$ select public.set_payment_accounts(' @Bob-Example ', '+1 (555) 010-0142') $$, 'an @ and phone punctuation are fine');
select results_eq($$ select venmo, zelle from public.payment_accounts $$, $$ values ('Bob-Example', '5550100142') $$, 'and are tidied up');
select lives_ok($$ select public.set_payment_accounts('Bob-Example', ' Bob@Example.com ') $$, 'Zelle can be an email');
select is((select zelle from public.payment_accounts), 'bob@example.com', 'saved in lower case');
select throws_ok($$ select public.set_payment_accounts('bob example', null) $$, 'P0001', 'invalid_venmo', 'no spaces in a Venmo username');
select throws_ok($$ select public.set_payment_accounts('bob&amount=1', null) $$, 'P0001', 'invalid_venmo', 'or anything that could change a link');
select throws_ok($$ select public.set_payment_accounts(null, '555-0142') $$, 'P0001', 'invalid_zelle', 'a short phone number is refused');
select throws_ok($$ select public.set_payment_accounts(null, 'bob@') $$, 'P0001', 'invalid_zelle', 'and half an email');
select throws_ok($$ insert into public.payment_accounts (user_id, venmo) values (pg_temp.uid('c'), 'x') $$, '42501', null, 'nobody writes the table directly');

-- Who sees them. Bob is public, and shares a group with Alice and Carol.
select ok(pg_temp.sees('b'), 'you see your own');
select pg_temp.act_as('c');
select ok(not pg_temp.sees('b'), 'being in the same group is not enough');
select pg_temp.act_as('d');
select ok(not pg_temp.sees('b'), 'nor is a public profile');
select public.follow_user(pg_temp.uid('b'));
select ok(not pg_temp.sees('b'), 'nor is following');
select pg_temp.act_as('b');
select public.follow_user(pg_temp.uid('d'));
select pg_temp.act_as('d');
select ok(pg_temp.sees('b'), 'friends see them');

-- A settle-up night Alice hosts without playing: Carol loses $20 to Bob.
select set_config('role', 'postgres', true);
insert into public.sessions (id, group_id, owner_id, created_by, status, ended_at, money_mode) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', pg_temp.uid('a'), pg_temp.uid('a'), 'ended', now(), 'settle');
insert into public.session_players (id, session_id, user_id, display_name, is_live) values
  ('30000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-000000000001', pg_temp.uid('b'), 'Bob', false),
  ('30000000-0000-0000-0000-00000000000c', '20000000-0000-0000-0000-000000000001', pg_temp.uid('c'), 'Carol', false);
insert into public.debts (id, session_id, kind, debtor_player_id, creditor_player_id, host_id, amount_cents) values
  ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'settle',
   '30000000-0000-0000-0000-00000000000c', '30000000-0000-0000-0000-00000000000b', pg_temp.uid('a'), 2000);
select pg_temp.act_as('c');
select ok(pg_temp.sees('b'), 'someone who owes you sees them');
select public.set_payment_accounts('carol-example', null);
select pg_temp.act_as('b');
select ok(pg_temp.sees('c'), 'and you see theirs');
select pg_temp.act_as('a');
select ok(not pg_temp.sees('b'), 'the host of a settle-up night has no need to');
select pg_temp.act_as('c');
select public.pay_debt('40000000-0000-0000-0000-000000000001', 2000, 'app');
select ok(pg_temp.sees('b'), 'still there while the payment waits for a yes');
select pg_temp.act_as('b');
select public.answer_debt_payment((select batch_id from public.debt_payments), true);
select pg_temp.act_as('c');
select ok(not pg_temp.sees('b'), 'gone once it is paid');

-- A bank debt is owed to whoever hosted.
select set_config('role', 'postgres', true);
insert into public.debts (session_id, kind, debtor_player_id, host_id, amount_cents) values
  ('20000000-0000-0000-0000-000000000001', 'bank', '30000000-0000-0000-0000-00000000000b', pg_temp.uid('a'), 500);
select pg_temp.act_as('a');
select ok(pg_temp.sees('b'), 'a host sees how to pay someone who owes them');

-- A block hides them, whatever is owed.
select set_config('role', 'postgres', true);
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('b'), pg_temp.uid('a'));
select pg_temp.act_as('a');
select ok(not pg_temp.sees('b'), 'not across a block');

-- Taking them away.
select pg_temp.act_as('b');
select lives_ok($$ select public.set_payment_accounts('', ' ') $$, 'blank clears both');
select ok(not pg_temp.sees('b'), 'and nothing is left');
select set_config('role', 'postgres', true);
select set_config('request.jwt.claims', '', true);
select ok(not has_function_privilege('anon', 'public.set_payment_accounts(text, text)', 'execute'), 'signed-out users cannot save any');

select * from finish();
rollback;
