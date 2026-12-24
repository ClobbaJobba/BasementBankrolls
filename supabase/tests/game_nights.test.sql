-- Game nights: scheduling, answers, seats and the waitlist, the address, and starting one.
begin;
create extension if not exists pgtap with schema extensions;
select plan(46);

insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-00000000000' || x)::uuid, x || '@test.local' from unnest(array['a','b','c','d','e']) x;
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave'),
  ('00000000-0000-0000-0000-00000000000e', 'eve', 'Eve');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 'ABC234'),
  ('10000000-0000-0000-0000-000000000002', 'Other', '00000000-0000-0000-0000-00000000000e', 'ABC235');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', 'member'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000e', 'owner'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000c', 'member');
insert into public.game_presets (id, owner_id, name, game_kind, settings, money_mode) values
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Bob''s 20', 'poker_cash',
   '{"variant":"NLH","smallBlindCents":10,"bigBlindCents":20}', 'settle');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.night() returns uuid language sql security definer as $$
  select id from public.game_nights where place = 'Bob''s place' limit 1;
$$;
create function pg_temp.line() returns text language sql security definer as $$
  select string_agg(username || case when seated then '' else '?' end, ' ' order by l.place)
    from private.night_line(pg_temp.night()) l join public.profiles p on p.id = l.user_id;
$$;

-- Scheduling -----------------------------------------------------------------------------
select pg_temp.act_as('e');
select throws_ok($$ select public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '1 day') $$,
  'P0001', 'not_allowed', 'an outsider cannot schedule');
select pg_temp.act_as('b');
select throws_ok($$ select public.schedule_game('10000000-0000-0000-0000-000000000001', now() - interval '1 minute') $$,
  'P0001', 'night_in_past', 'not in the past');
select throws_ok($$ select public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '1 day', p_seats => 1) $$,
  'P0001', 'invalid_seats', 'two seats at least');
select throws_ok($$ select public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '1 day', p_place => repeat('x', 61)) $$,
  'P0001', 'text_too_long', 'a place is a short name');
select throws_ok($$ select public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '1 day', p_settings => '{"nonsense":1}') $$,
  'P0001', 'invalid_settings', 'the setup is checked now, not on the night');
select lives_ok($$ select public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '1 day', ' Bob''s place ', '12 Elm St', 2,
  p_preset => '20000000-0000-0000-0000-00000000000b', p_note => ' ') $$, 'a member schedules one by default');
select results_eq($$ select place, money_mode, settings ->> 'bigBlindCents', note, status from public.game_nights $$,
  $$ values ('Bob''s place', 'settle', '20', null::text, 'scheduled') $$, 'the preset''s setup is copied onto it');
select is(pg_temp.line(), 'bob', 'the host is in');
reset role;
update public.groups set session_starters = 'admins' where name = 'Friday';
select pg_temp.act_as('c');
select throws_ok($$ select public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '1 day') $$,
  'P0001', 'not_allowed', 'the who-can-start setting counts here too');
reset role;
update public.groups set session_starters = 'members' where name = 'Friday';

-- Answers, seats and the waitlist ----------------------------------------------------------
select pg_temp.act_as('e');
select throws_ok($$ select public.answer_game_night(pg_temp.night(), 'in') $$, 'P0001', 'not_allowed', 'an outsider cannot answer');
select is((select count(*)::int from public.my_game_nights(p_night => pg_temp.night())), 0, 'or see it');
select is((select count(*)::int from public.game_night_people(pg_temp.night())), 0, 'or see who''s coming');
select is((select count(*)::int from public.game_nights) + (select count(*)::int from public.game_night_answers), 0, 'or read the tables');
select pg_temp.act_as('c');
select throws_ok($$ select public.answer_game_night(pg_temp.night(), 'perhaps') $$, 'P0001', 'invalid_answer', 'In, Maybe or Out');
select results_eq($$ select my_answer, my_place, in_count, address, can_manage from public.my_game_nights() $$,
  $$ values (null::text, null::int, 1, null::text, false) $$, 'no answer yet, and no address');
select public.answer_game_night(pg_temp.night(), 'in');
select is((select address from public.my_game_nights()), '12 Elm St', 'the address shows once you''re in');
select pg_temp.act_as('d');
select public.answer_game_night(pg_temp.night(), 'in');
select is(pg_temp.line(), 'bob carol dave?', 'past the seats is the waitlist');
select is((select my_place from public.my_game_nights()), 3, 'and you see your place in line');
select is((select address from public.my_game_nights()), null, 'the waitlist does not get the address');
select is((select count(*)::int from public.game_night_addresses), 0, 'not even from the table');
select pg_temp.act_as('c');
select public.answer_game_night(pg_temp.night(), 'in');
select is(pg_temp.line(), 'bob carol dave?', 'saying In again keeps your place');
select public.answer_game_night(pg_temp.night(), 'out');
select is(pg_temp.line(), 'bob dave', 'when someone drops out the next person moves up');
select is((select address from public.my_game_nights()), null, 'and the address goes away again');
select public.answer_game_night(pg_temp.night(), 'in');
select is(pg_temp.line(), 'bob dave carol?', 'coming back puts you last');
select results_eq($$ select username, answer, place, seated from public.game_night_people(pg_temp.night()) $$,
  $$ values ('bob', 'in', 1, true), ('dave', 'in', 2, true), ('carol', 'in', 3, false), ('alice', null::text, null::int, false) $$,
  'the list has everyone in the group, in order');

-- Changing it --------------------------------------------------------------------------------
select pg_temp.act_as('a');
select throws_ok($$ select public.update_game_night(pg_temp.night(), now() + interval '2 days') $$, 'P0001', 'not_allowed',
  'only the host changes it, since they are the one with the address');
select is((select can_manage from public.my_game_nights()), true, 'but the owner can start it or call it off');
select pg_temp.act_as('b');
select lives_ok($$ select public.update_game_night(pg_temp.night(), now() + interval '2 days', 'Bob''s place', null, 3) $$, 'the host changes it');
select is(pg_temp.line(), 'bob dave carol', 'one more seat takes one off the waitlist');
select is((select address from public.my_game_nights()), null, 'blank clears the address');
select public.update_game_night(pg_temp.night(), now() + interval '2 days', 'Bob''s place', '12 Elm St', 3, p_preset => '20000000-0000-0000-0000-00000000000b');

-- Starting it --------------------------------------------------------------------------------
select pg_temp.act_as('c');
select throws_ok($$ select public.start_game_night(pg_temp.night()) $$, 'P0001', 'not_allowed', 'a player cannot start it');
select public.start_session('10000000-0000-0000-0000-000000000002');  -- Carol is busy in another game
select pg_temp.act_as('a');
create temp table s as select * from public.start_game_night(pg_temp.night());
grant select on s to authenticated;
select results_eq($$ select owner_id, money_mode, settings ->> 'bigBlindCents', preset_id from s $$,
  $$ values ('00000000-0000-0000-0000-00000000000a'::uuid, 'settle', '20', null::uuid) $$,
  'an admin can start it without being able to use the host''s own preset');
select results_eq($$ select display_name from public.session_players where session_id = (select id from s) order by 1 $$,
  $$ values ('Bob'), ('Dave') $$, 'everyone with a seat is seated, except someone in another game; Alice hosts without playing');
select results_eq($$ select status, session_id from public.game_nights where id = pg_temp.night() $$,
  $$ select 'started', id from s $$, 'the night points to the session');
select throws_ok($$ select public.start_game_night(pg_temp.night()) $$, 'P0001', 'night_closed', 'it only starts once');
select throws_ok($$ select public.answer_game_night(pg_temp.night(), 'out') $$, 'P0001', 'night_closed', 'answers stop once it starts');
select is((select count(*)::int from public.my_game_nights()), 0, 'and it leaves Coming up');
select is((select status from public.my_game_nights(p_night => pg_temp.night())), 'started', 'its own page still opens');

reset role;
update public.sessions set status = 'ended', ended_at = now();
update public.session_players set is_live = false;
select pg_temp.act_as('b');
select public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '1 hour', 'Again');
create temp table again as select * from public.start_game_night((select id from public.my_game_nights()));
grant select on again to authenticated;
select is((select string_agg(display_name, ',') from public.session_players where session_id = (select id from again)), 'Bob',
  'a host who is in gets their own seat');

-- Calling it off, and leaving ----------------------------------------------------------------
select pg_temp.act_as('d');
create temp table n as select * from public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '3 days', 'Dave''s', '9 Oak Ave');
grant select on n to authenticated;
select pg_temp.act_as('c');
select public.answer_game_night((select id from n), 'in');
select throws_ok($$ select public.cancel_game_night((select id from n)) $$, 'P0001', 'not_allowed', 'a player cannot call it off');
reset role;
delete from public.group_members where user_id = '00000000-0000-0000-0000-00000000000c';
select is((select count(*)::int from public.game_night_answers where night_id = (select id from n)), 1, 'leaving the group gives up the seat');
delete from public.group_members where user_id = '00000000-0000-0000-0000-00000000000d';
select is((select status from public.game_nights where id = (select id from n)), 'cancelled', 'a night is called off when its host leaves');
select is((select count(*)::int from public.game_night_addresses where night_id = (select id from n)), 0, 'and their address is gone');
select pg_temp.act_as('b');
create temp table m as select * from public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '3 days');
grant select on m to authenticated;
select lives_ok($$ select public.cancel_game_night((select id from m)) $$, 'the host calls one off');
reset role;
update public.game_nights set status = 'scheduled', starts_at = now() - interval '13 hours' where id = (select id from m);
select pg_temp.act_as('b');
select is((select count(*)::int from public.my_game_nights()), 0, 'a night nobody started drops off after 12 hours');
reset role;
select lives_ok($$ delete from public.groups where name = 'Friday' $$, 'deleting the group takes its nights with it');

select * from finish();
rollback;
