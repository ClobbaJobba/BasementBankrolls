-- Undoing a buy-in or cash-out keeps its line in the history.
begin;
create extension if not exists pgtap with schema extensions;

select plan(15);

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
select public.start_session('10000000-0000-0000-0000-000000000001', p_settings => '{"payments": ["cash", "app"]}', p_playing => false);
select pg_temp.act_as('b'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('c'); select public.join_session(pg_temp.sid());

select public.add_buy_in(pg_temp.seat('c'), 2000);
select lives_ok($$ select public.remove_buy_in((select id from public.buy_ins)) $$, 'a player undoes their own before it is approved');
select public.add_buy_in(pg_temp.seat('c'), 5000);
select pg_temp.act_as('a');
select public.approve_buy_ins(pg_temp.seat('c'));
select pg_temp.act_as('c');
select throws_ok($$ select public.remove_buy_in((select id from public.buy_ins)) $$, 'P0001', 'already_approved', 'not after');
select throws_ok($$ select public.undo_cash_out(pg_temp.seat('c')) $$, 'P0001', 'no_cash_out', 'nothing to undo before they cash out');
select public.set_cash_out(pg_temp.seat('c'), 4000);
select lives_ok($$ select public.undo_cash_out(pg_temp.seat('c')) $$, 'a player takes back their own cash-out');
select results_eq($$ select cash_out_cents, is_live, cash_out_at from public.session_players where id = pg_temp.seat('c') $$,
  $$ values (null::bigint, true, null::timestamptz) $$, 'and is in the game again');
select public.set_cash_out(pg_temp.seat('c'), 4000);
select pg_temp.act_as('a');
select public.approve_cash_out(pg_temp.seat('c'));
select public.set_cash_out_paid(pg_temp.seat('c'), 4000);
select pg_temp.act_as('c');
select throws_ok($$ select public.undo_cash_out(pg_temp.seat('c')) $$, 'P0001', 'already_approved', 'not once it is approved');
select pg_temp.act_as('b');
select throws_ok($$ select public.undo_cash_out(pg_temp.seat('c')) $$, 'P0001', 'not_allowed', 'nobody undoes someone else''s');

-- They're playing somewhere else by now.
reset role;
insert into public.sessions (id, group_id, name, owner_id, status)
  select '20000000-0000-0000-0000-000000000009', group_id, 'Other', owner_id, 'live' from public.sessions limit 1;
insert into public.session_players (id, session_id, user_id, display_name, is_live)
  values ('30000000-0000-0000-0000-000000000009', '20000000-0000-0000-0000-000000000009', pg_temp.uid('c'), 'Carol', true);
create function pg_temp.first_seat() returns uuid language sql security definer as $$
  select id from public.session_players where user_id = pg_temp.uid('c') and id <> '30000000-0000-0000-0000-000000000009' $$;
select pg_temp.act_as('a');
select throws_ok($$ select public.undo_cash_out(pg_temp.first_seat()) $$, 'P0001', 'playing_elsewhere', 'nobody is in two games at once');
reset role;
delete from public.sessions where id = '20000000-0000-0000-0000-000000000009';

select pg_temp.act_as('a');
select lives_ok($$ select public.undo_cash_out(pg_temp.seat('c')) $$, 'the host undoes an approved one');
select is((select count(*)::int from public.cash_out_payments), 0, 'and how it was paid out goes with it');
select lives_ok($$ select public.remove_buy_in((select id from public.buy_ins)) $$, 'the host undoes an approved buy-in');

select pg_temp.act_as('b');
select results_eq($$ select kind, old_cents, edited_by_name, was_approved, approved_by_name, entered_at is not null from public.poker_edits order by kind, old_cents, was_approved $$,
  $$ values ('buy_in_removed', 2000::bigint, 'Carol', false, null::text, true), ('buy_in_removed', 5000::bigint, 'Alice', true, 'Alice', true),
            ('cash_out_undone', 4000::bigint, 'Carol', false, null, true), ('cash_out_undone', 4000::bigint, 'Alice', true, 'Alice', true) $$,
  'everyone sees what was undone, by whom, and who had approved it');

-- Once it's over, a cash-out can be changed but not taken back.
select pg_temp.act_as('a');
select public.add_buy_in(pg_temp.seat('c'), 1000);
select public.set_cash_outs(pg_temp.sid(), jsonb_build_array(
  jsonb_build_object('player', pg_temp.seat('c'), 'cents', 1000), jsonb_build_object('player', pg_temp.seat('b'), 'cents', 0)));
select lives_ok($$ select public.end_session(pg_temp.sid()) $$, 'the session ends as usual');
select throws_ok($$ select public.undo_cash_out(pg_temp.seat('c')) $$, 'P0001', 'session_ended', 'no undoing a cash-out after');
select is((select status from public.sessions), 'ended', 'it stays ended');

select * from finish();
rollback;
