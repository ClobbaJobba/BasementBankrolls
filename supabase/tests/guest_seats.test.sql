-- Guest seats: holding one on a game night, the line, letting go, starting, and merging.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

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
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000e', 'owner');
insert into public.group_guests (id, group_id, display_name) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Mike'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Jess'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'Tony'),
  ('30000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000002', 'Stranger');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.night() returns uuid language sql security definer as $$ select id from public.game_nights order by created_at, starts_at limit 1 $$;
create function pg_temp.guest(p_name text) returns uuid language sql security definer as $$ select id from public.group_guests where display_name = p_name $$;
create function pg_temp.line() returns text language sql security definer as $$
  select string_agg(coalesce(p.display_name, g.display_name) || case when seated then '' else '?' end, ' ' order by l.place)
    from private.night_line(pg_temp.night()) l left join public.profiles p on p.id = l.user_id left join public.group_guests g on g.id = l.guest_id;
$$;
-- Notifications since last asked: "b: title".
create function pg_temp.sent() returns text language plpgsql security definer as $$
declare
  v_out text;
begin
  select string_agg(format('%s: %s', substring(m ->> 'to' from '\[(.)\]'), m ->> 'title'), E'\n' order by q.id, m ->> 'to')
    into v_out from net.http_request_queue q, jsonb_array_elements(convert_from(q.body, 'utf8')::jsonb) m;
  delete from net.http_request_queue;
  return v_out;
end;
$$;
grant execute on all functions in schema pg_temp to public;
insert into public.push_tokens (token, user_id, time_zone)
  select format('ExponentPushToken[%s]', x), ('00000000-0000-0000-0000-00000000000' || x)::uuid, 'America/New_York' from unnest(array['a','b','c','d']) x;

-- Holding ------------------------------------------------------------------------------------
select pg_temp.act_as('b');
select public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '1 day', 'Bob''s', '12 Elm St', 4);
select pg_temp.act_as('e');
select throws_ok($$ select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Mike')) $$, 'P0001', 'not_allowed', 'an outsider cannot hold a seat');
select is((select count(*)::int from public.game_night_guests), 0, 'or see who is');
select pg_temp.act_as('c');
select throws_ok($$ select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Mike')) $$, 'P0001', 'not_allowed', 'a player has to be in first');
select public.answer_game_night(pg_temp.night(), 'maybe');
select throws_ok($$ select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Mike')) $$, 'P0001', 'not_allowed', 'Maybe is not in');
select public.answer_game_night(pg_temp.night(), 'in');
select throws_ok($$ select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Stranger')) $$, 'P0001', 'not_found', 'only this group''s guests');
select lives_ok($$ select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Mike')) $$, 'a player who is in holds a seat');
select throws_ok($$ insert into public.game_night_guests (night_id, guest_id, held_by) values (pg_temp.night(), pg_temp.guest('Jess'), auth.uid()) $$,
  '42501', null, 'only through the function');
select is(pg_temp.line(), 'Bob Carol Mike', 'the guest is in line with everyone');
select results_eq($$ select in_count, my_place from public.my_game_nights() $$, $$ values (3, 2) $$, 'and counts');
select pg_temp.act_as('b');
select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Mike'));
select is((select held_by from public.game_night_guests), '00000000-0000-0000-0000-00000000000c'::uuid, 'holding a guest who is coming changes nothing');
select pg_temp.act_as('a');
select lives_ok($$ select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Jess')) $$, 'an admin can without playing');
select pg_temp.act_as('d');
select public.answer_game_night(pg_temp.night(), 'in');
select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Tony'));
select is(pg_temp.line(), 'Bob Carol Mike Jess Dave? Tony?', 'guests fill seats, and wait when it is full');
select is((select address from public.my_game_nights()), null, 'someone a guest is ahead of is on the waitlist, without the address');
select results_eq($$ select display_name, username, answer, place, seated, held_by_name from public.game_night_people(pg_temp.night()) $$,
  $$ values ('Bob', 'bob', 'in', 1, true, null::text), ('Carol', 'carol', 'in', 2, true, null), ('Mike', null, 'in', 3, true, 'Carol'),
            ('Jess', null, 'in', 4, true, 'Alice'), ('Dave', 'dave', 'in', 5, false, null), ('Tony', null, 'in', 6, false, 'Dave'),
            ('Alice', 'alice', null, null, false, null) $$, 'the list has guests and who is bringing them');
select pg_temp.act_as('e');
select is((select count(*)::int from public.game_night_people(pg_temp.night())), 0, 'an outsider sees nobody, guests included');

-- Letting go ------------------------------------------------------------------------------------
select pg_temp.act_as('c');
select throws_ok($$ select public.release_night_seat(pg_temp.night(), pg_temp.guest('Jess')) $$, 'P0001', 'not_allowed', 'not someone else''s guest');
select pg_temp.sent();
select pg_temp.act_as('a');
select public.release_night_seat(pg_temp.night(), pg_temp.guest('Jess'));
select is(pg_temp.line(), 'Bob Carol Mike Dave Tony?', 'the next in line moves up');
select is(pg_temp.sent(), 'd: You''ve got a seat: Friday', 'and hears about it');
select pg_temp.act_as('b');
select lives_ok($$ select public.release_night_seat(pg_temp.night(), pg_temp.guest('Mike')) $$, 'the host can let any guest go');
select is(pg_temp.sent(), 'd: Tony has a seat: Friday', 'a guest who moves up: whoever is bringing them hears');
select pg_temp.act_as('c');
select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Mike'));
select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Jess'));
select is(pg_temp.line(), 'Bob Carol Dave Tony Mike? Jess?', 'coming back goes last');
select public.release_night_seat(pg_temp.night(), pg_temp.guest('Jess'));
select is(pg_temp.sent(), null, 'leaving the waitlist frees no seat');
select pg_temp.act_as('d');
select public.answer_game_night(pg_temp.night(), 'out');
select is(pg_temp.line(), 'Bob Carol Mike', 'dropping out takes your guests too');
select is(pg_temp.sent(), 'c: Mike has a seat: Friday', 'and the seats go to the next in line, once');
select pg_temp.act_as('b');
select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Jess'));
select public.answer_game_night(pg_temp.night(), 'out');
select is(pg_temp.line(), 'Carol Mike Jess', 'a host who is not playing keeps their guests');

-- Starting -----------------------------------------------------------------------------------------
select pg_temp.act_as('b');
select public.update_game_night(pg_temp.night(), now() + interval '1 day', 'Bob''s', null, 2);
select pg_temp.act_as('a');
create temp table busy as select * from public.start_session('10000000-0000-0000-0000-000000000001');
grant select on busy to authenticated;
select pg_temp.act_as('b');
create temp table s as select * from public.start_game_night(pg_temp.night());
grant select on s to authenticated;
select results_eq($$ select display_name, guest_id is not null from public.session_players where session_id = (select id from s) order by 1 $$,
  $$ values ('Carol', false), ('Mike', true) $$, 'guests with a seat are at the table, waiting ones are not');
select throws_ok($$ select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Tony')) $$, 'P0001', 'night_closed', 'no more holding once it starts');
select throws_ok($$ select public.release_night_seat(pg_temp.night(), pg_temp.guest('Mike')) $$, 'P0001', 'night_closed', 'or letting go');

reset role;
delete from public.game_nights;
select pg_temp.act_as('d');
select public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '1 day', 'Dave''s', null, 2);
select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Mike'));
select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Tony'));
reset role;
create temp table night2 as select pg_temp.night() as id;
grant select on night2 to authenticated;
select pg_temp.act_as('d');
select lives_ok($$ select public.start_game_night((select id from night2)) $$, 'a guest in another live game does not stop the start');
select is((select string_agg(display_name, ',') from public.session_players where session_id = (select session_id from public.game_nights)), 'Dave',
  'they are just left out');

-- Merging and leaving ----------------------------------------------------------------------------------
reset role;
update public.sessions set status = 'ended', ended_at = now();
update public.session_players set is_live = false;
delete from public.game_nights;
select pg_temp.act_as('b');
select public.schedule_game('10000000-0000-0000-0000-000000000001', now() + interval '1 day', 'Bob''s', null, 3);
select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Tony'));
select pg_temp.act_as('c');
select public.answer_game_night(pg_temp.night(), 'in');
select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Jess'));
select is(pg_temp.line(), 'Bob Tony Carol Jess?', 'another night');
select pg_temp.sent();
select pg_temp.act_as('a');
select lives_ok($$ select public.merge_guest(pg_temp.guest('Tony'), '00000000-0000-0000-0000-00000000000d') $$, 'Tony turns out to be Dave');
select is(pg_temp.line(), 'Bob Dave Carol Jess?', 'the account takes the guest''s place');
select is(pg_temp.sent(), null, 'and nobody is told a seat opened');
reset role;
delete from public.group_members where user_id = '00000000-0000-0000-0000-00000000000c';
select is(pg_temp.line(), 'Bob Dave', 'leaving the group gives up the seats you held');
select pg_temp.act_as('b');
select public.hold_night_seat(pg_temp.night(), pg_temp.guest('Jess'));
reset role;
select lives_ok($$ delete from public.groups where name = 'Friday' $$, 'deleting the group still works');
select is((select count(*)::int from public.game_night_guests), 0, 'and takes the held seats with it');

select * from finish();
rollback;
