-- Hosting: running a session without playing, co-hosts, and who approved what.
begin;
create extension if not exists pgtap with schema extensions;

select plan(44);

insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-00000000000' || x)::uuid, x || '@test.local' from unnest(array['a','b','c','d','e']) x;
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave'),
  ('00000000-0000-0000-0000-00000000000e', 'eve', 'Eve');
-- Eve owns the group so Alice hosts as a plain member. Dave isn't in it.
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000e', 'ABC234');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000e', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member');

create function pg_temp.uid(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || p)::uuid $$;
create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.sid() returns uuid language sql security definer as $$
  select id from public.sessions where status = 'live' order by started_at desc limit 1 $$;
create function pg_temp.seat(p text) returns uuid language sql security definer as $$
  select id from public.session_players where user_id = pg_temp.uid(p) and session_id = pg_temp.sid() $$;

-- Hosting without playing ----------------------------------------------------------------
select pg_temp.act_as('a');
select lives_ok($$ select public.start_session('10000000-0000-0000-0000-000000000001', p_playing => false,
  p_settings => '{"variant":"NLH","smallBlindCents":10,"bigBlindCents":20,"maxBuyInCents":4000}') $$, 'start without playing');
select is((select count(*)::int from public.session_players), 0, 'the host has no seat');
select is((select session_id from public.my_live_session()), pg_temp.sid(), 'but it is still their live session');
select throws_ok($$ select public.end_session(pg_temp.sid()) $$, 'P0001', 'no_players', 'an empty session cannot be ended');
select lives_ok($$ select public.join_session(pg_temp.sid()) $$, 'the host can sit down later');
select lives_ok($$ select public.remove_seat(pg_temp.seat('a')) $$, 'and get up again before buying in');
select is((select owner_id from public.sessions where id = pg_temp.sid()), pg_temp.uid('a'), 'still running it');

select pg_temp.act_as('b'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('c'); select public.join_session(pg_temp.sid());
select throws_ok($$ select public.delete_session(pg_temp.sid()) $$, 'P0001', 'not_allowed', 'a player cannot delete it');

-- Choosing co-hosts ------------------------------------------------------------------------
select pg_temp.act_as('b');
select throws_ok($$ select public.set_cohost(pg_temp.sid(), pg_temp.uid('b'), true) $$, 'P0001', 'not_allowed', 'a player cannot make themselves a co-host');
select throws_ok($$ select public.approve_buy_ins(pg_temp.seat('c')) $$, 'P0001', 'not_allowed', 'a player cannot approve');
select pg_temp.act_as('a');
select throws_ok($$ select public.set_cohost(pg_temp.sid(), pg_temp.uid('d'), true) $$, 'P0001', 'invalid_user', 'a co-host has to be in the group');
select throws_ok($$ select public.set_cohost(pg_temp.sid(), pg_temp.uid('a'), true) $$, 'P0001', 'invalid_user', 'the host cannot be their own co-host');
select lives_ok($$ select public.set_cohost(pg_temp.sid(), pg_temp.uid('b'), true) $$, 'the host adds a co-host');
select pg_temp.act_as('c');
select is((select count(*)::int from public.session_cohosts), 1, 'the group can see who co-hosts');
select pg_temp.act_as('d');
select is((select count(*)::int from public.session_cohosts), 0, 'others cannot');

-- What a co-host can do ----------------------------------------------------------------------
select pg_temp.act_as('c');
select public.add_buy_in(pg_temp.seat('c'), 2000);
select pg_temp.act_as('b');
select is(public.approve_buy_ins(pg_temp.seat('c')), 1, 'a co-host approves a buy-in');
select is((select approved_by from public.buy_ins), pg_temp.uid('b'), 'and it says who did');
select ok((select approved from public.add_buy_in(pg_temp.seat('c'), 9000)), 'a co-host adds one for someone else, past the limit, already approved');
select throws_ok($$ select public.add_buy_in(pg_temp.seat('b'), 9000) $$, 'P0001', 'buy_in_above_max', 'the limit holds for their own');
select ok(not (select approved from public.add_buy_in(pg_temp.seat('b'), 3000)), 'and their own waits for approval');
select throws_ok($$ select public.approve_buy_ins(pg_temp.seat('b')) $$, 'P0001', 'own_numbers', 'they cannot approve it themselves');
create temp table g as select * from public.add_guest('10000000-0000-0000-0000-000000000001', 'Gus');
create temp table gs as select * from public.add_guest_to_session(pg_temp.sid(), (select id from g));
select is((select count(*)::int from gs), 1, 'a co-host seats a guest');
select lives_ok($$ select public.remove_seat((select id from gs)) $$, 'and takes an empty seat off');
select throws_ok($$ select public.end_session(pg_temp.sid()) $$, 'P0001', 'not_allowed', 'a co-host cannot end it');
select throws_ok($$ select public.transfer_session_owner(pg_temp.sid(), pg_temp.uid('b')) $$, 'P0001', 'not_allowed', 'or take it over');
select throws_ok($$ select public.set_cohost(pg_temp.sid(), pg_temp.uid('c'), true) $$, 'P0001', 'not_allowed', 'or add co-hosts');

select pg_temp.act_as('a');
select public.join_session(pg_temp.sid());
select pg_temp.act_as('b');
select throws_ok($$ select public.remove_seat(pg_temp.seat('a')) $$, 'P0001', 'not_allowed', 'or take the host''s seat away');
select pg_temp.act_as('a');
select public.remove_seat(pg_temp.seat('a'));
select public.approve_buy_ins(pg_temp.seat('b'));

-- Cash-outs
select pg_temp.act_as('b');
select ok(not (select cash_out_approved from public.set_cash_out(pg_temp.seat('b'), 4000)), 'a co-host''s own cash-out waits');
select throws_ok($$ select public.approve_cash_out(pg_temp.seat('b')) $$, 'P0001', 'own_numbers', 'and they cannot approve it');
select is((select cash_out_approved_by from public.set_cash_out(pg_temp.seat('c'), 10000)), pg_temp.uid('b'), 'one they enter for someone else is approved by them');
select pg_temp.act_as('c');
select throws_ok($$ select public.set_cash_out(pg_temp.seat('c'), 9999) $$, 'P0001', 'already_approved', 'so the player cannot change it');
select pg_temp.act_as('a');
select is((select cash_out_approved_by from public.approve_cash_out(pg_temp.seat('b'))), pg_temp.uid('a'), 'the host approves the co-host''s');
select is((select cash_out_approved_by from public.approve_cash_out(pg_temp.seat('c'))), pg_temp.uid('b'), 'approving twice keeps the first name');

-- Taking it back, and handing over
select public.set_cohost(pg_temp.sid(), pg_temp.uid('b'), false);
select pg_temp.act_as('b');
select throws_ok($$ select public.set_cash_out(pg_temp.seat('c'), 1) $$, 'P0001', 'not_allowed', 'a former co-host is a player again');
select pg_temp.act_as('a');
select throws_ok($$ select public.transfer_session_owner(pg_temp.sid(), pg_temp.uid('e')) $$, 'P0001', 'invalid_new_owner', 'only a player or co-host can take over');
select public.set_cohost(pg_temp.sid(), pg_temp.uid('e'), true);
select is((select owner_id from public.transfer_session_owner(pg_temp.sid(), pg_temp.uid('e'))), pg_temp.uid('e'), 'a co-host with no seat can');
select is((select count(*)::int from public.session_cohosts), 0, 'and stops being a co-host');
select pg_temp.act_as('e');
select public.set_cohost(pg_temp.sid(), pg_temp.uid('b'), true);
create temp table ended as select pg_temp.sid() as id, pg_temp.seat('c') as carol;
select lives_ok($$ select public.end_session(pg_temp.sid()) $$, 'the new host ends it');
select is((select count(*)::int from public.session_results where session_id = (select id from ended)), 2, 'with results for the two who played, none for either host');
select pg_temp.act_as('b');
select throws_ok($$ select public.set_cash_out((select carol from ended), 1) $$, 'P0001', 'session_ended', 'co-hosts cannot change it afterwards');

-- Cancelling, and a host who deletes their account ---------------------------------------------
select pg_temp.act_as('a');
select public.start_session('10000000-0000-0000-0000-000000000001', p_playing => false);
select lives_ok($$ select public.delete_session(pg_temp.sid()) $$, 'an empty live session can be cancelled');
select public.start_session('10000000-0000-0000-0000-000000000001');
select throws_ok($$ select public.delete_session(pg_temp.sid()) $$, 'P0001', 'session_live', 'one with someone in it cannot');
select pg_temp.act_as('b'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('a'); select public.set_cohost(pg_temp.sid(), pg_temp.uid('c'), true);
reset role;
select public.anonymize_user(pg_temp.uid('a'));
select is((select owner_id from public.sessions where status = 'live'), pg_temp.uid('c'), 'the co-host takes over from a deleted account');
select is((select count(*)::int from public.session_cohosts where session_id = pg_temp.sid()), 0, 'as the host');

select * from finish();
rollback;
