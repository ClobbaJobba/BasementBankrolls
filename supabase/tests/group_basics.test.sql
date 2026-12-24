-- Group basics: house rules, removing members, empty seats and buy-in limits.
begin;
create extension if not exists pgtap with schema extensions;

select plan(41);

insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-00000000000' || x)::uuid, x || '@test.local' from unnest(array['a','b','c','d','e']) x;
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave'),
  ('00000000-0000-0000-0000-00000000000e', 'eve', 'Eve');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 'ABC234');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'admin'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', 'admin');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.seat(p_user text) returns uuid language sql security definer as $$
  select id from public.session_players where user_id = ('00000000-0000-0000-0000-00000000000' || p_user)::uuid;
$$;

-- House rules --------------------------------------------------------------------------
select pg_temp.act_as('c');
select throws_ok($$ select public.set_group_rules('10000000-0000-0000-0000-000000000001', 'x', 'y') $$,
  'P0001', 'not_allowed', 'a member cannot write the rules');
select pg_temp.act_as('b');
select lives_ok($$ select public.set_group_rules('10000000-0000-0000-0000-000000000001', ' No phones ', ' Split it ') $$, 'an admin writes the rules');
select pg_temp.act_as('c');
select results_eq($$ select house_rules, bank_difference_note from public.groups $$,
  $$ values ('No phones', 'Split it') $$, 'members read them, trimmed');
select pg_temp.act_as('e');
select results_eq($$ select status, house_rules, bank_difference_note from public.request_to_join('abc234') $$,
  $$ values ('requested', 'No phones', 'Split it') $$, 'someone asking to join gets the rules');
select pg_temp.act_as('a');
select throws_ok($$ select public.set_group_rules('10000000-0000-0000-0000-000000000001', repeat('x', 2001), '') $$,
  'P0001', 'rules_too_long', 'house rules are 2,000 characters at most');
select throws_ok($$ select public.set_group_rules('10000000-0000-0000-0000-000000000001', '', repeat('x', 501)) $$,
  'P0001', 'rules_too_long', 'the bank note is 500 characters at most');
select public.set_group_rules('10000000-0000-0000-0000-000000000001', 'No phones', '  ');
select is((select bank_difference_note from public.groups), null, 'blank text clears one');

-- Buy-in limits and empty seats ----------------------------------------------------------
create temp table s as select * from public.start_session('10000000-0000-0000-0000-000000000001', 'poker_cash',
  '{"variant":"NLH","smallBlindCents":10,"bigBlindCents":20,"minBuyInCents":1000,"maxBuyInCents":4000}');
grant select on s to authenticated;
select pg_temp.act_as('c');
select public.join_session((select id from s));
select throws_ok($$ select public.add_buy_in(pg_temp.seat('c'), 4001) $$, 'P0001', 'buy_in_above_max', 'a player cannot go over the maximum');
select throws_ok($$ select public.add_buy_in(pg_temp.seat('c'), 999) $$, 'P0001', 'buy_in_below_min', 'or start under the minimum');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('c'), 1000) $$, 'the minimum itself is fine');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('c'), 500) $$, 'a small top-up is fine');
select throws_ok($$ select public.add_buy_in(pg_temp.seat('c'), 4001) $$, 'P0001', 'buy_in_above_max', 'a top-up over the maximum is not');
select throws_ok($$ select public.remove_seat(pg_temp.seat('c')) $$, 'P0001', 'seat_in_use', 'a seat with buy-ins stays');

select pg_temp.act_as('d');
select public.join_session((select id from s));
select throws_ok($$ select public.remove_seat(pg_temp.seat('c')) $$, 'P0001', 'not_allowed', 'you cannot take someone else off');
select lives_ok($$ select public.remove_seat(pg_temp.seat('d')) $$, 'you can leave a session you joined by mistake');
select is(pg_temp.seat('d'), null, 'and the seat is gone');
select lives_ok($$ select public.join_session((select id from s)) $$, 'you can join again');

select pg_temp.act_as('a');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('c'), 9000) $$, 'the host can go over the maximum');
select lives_ok($$ select public.add_buy_in(pg_temp.seat('a'), 100) $$, 'the host can go under the minimum');
select throws_ok($$ select public.remove_seat(pg_temp.seat('a')) $$, 'P0001', 'seat_in_use', 'the host stays once they have bought in');
select lives_ok($$ select public.remove_seat(pg_temp.seat('d')) $$, 'the host takes an empty seat off');
create temp table g as select * from public.add_guest('10000000-0000-0000-0000-000000000001', 'Gus');
create temp table gs as select * from public.add_guest_to_session((select id from s), (select id from g));
select lives_ok($$ select public.remove_seat((select id from gs)) $$, 'and a guest''s empty seat');

-- Removing members -----------------------------------------------------------------------
select throws_ok($$ select public.remove_group_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c') $$,
  'P0001', 'member_in_live_session', 'not while they are playing there');
select public.set_cash_out(pg_temp.seat('c'), 10500);
select throws_ok($$ select public.remove_group_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a') $$,
  'P0001', 'not_allowed', 'the owner cannot remove themselves');

select pg_temp.act_as('c');
select throws_ok($$ select public.remove_group_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d') $$,
  'P0001', 'not_allowed', 'a member cannot remove anyone');
select throws_ok($$ select * from public.list_group_bans('10000000-0000-0000-0000-000000000001') $$, 'P0001', 'not_allowed', 'or see who is banned');
select pg_temp.act_as('b');
select throws_ok($$ select public.remove_group_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d') $$,
  'P0001', 'not_allowed', 'an admin cannot remove another admin');
select throws_ok($$ select public.remove_group_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a') $$,
  'P0001', 'not_allowed', 'or the owner');
select throws_ok($$ select public.remove_group_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000e') $$,
  'P0001', 'not_a_member', 'or someone who is not in the group');
select lives_ok($$ select public.remove_group_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', true) $$,
  'an admin removes a member for good, once they have cashed out');
select ok(pg_temp.seat('c') is not null, 'their seat stays in the history');
select results_eq($$ select username from public.list_group_bans('10000000-0000-0000-0000-000000000001') $$, $$ values ('carol') $$, 'the ban is listed');

select pg_temp.act_as('c');
select throws_ok($$ select * from public.request_to_join('abc234') $$, 'P0001', 'invalid_invite', 'the code looks wrong to them');
select is((select count(*)::int from public.group_bans), 0, 'and they cannot see the ban');
select is((select count(*)::int from public.groups where not is_personal), 0, 'or the group');

select pg_temp.act_as('a');
select lives_ok($$ select public.lift_group_ban('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c') $$, 'the owner lifts the ban');
select pg_temp.act_as('c');
select is((select status from public.request_to_join('abc234')), 'requested', 'so they can ask again');

select pg_temp.act_as('a');
select lives_ok($$ select public.remove_group_member('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', true) $$, 'the owner removes an admin');
select lives_ok($$ select public.add_group_member('10000000-0000-0000-0000-000000000001', 'dave') $$, 'adding someone by username');
select is((select count(*)::int from public.list_group_bans('10000000-0000-0000-0000-000000000001')), 0, 'lifts their ban');
select ok(exists (select 1 from public.group_members where user_id = '00000000-0000-0000-0000-00000000000d'), 'and puts them back');

select * from finish();
rollback;
