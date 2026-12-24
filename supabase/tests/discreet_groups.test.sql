-- What members of a discreet group see of each other: everything, places only, or just their own.
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

-- Alice owns House and Bob is an admin. Carol, Dave and Ed are members, and Gus is a guest.
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || c)::uuid, c || '@test.local' from unnest(array['a','b','c','d','e']) c;
insert into public.profiles (id, username, display_name, visibility) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice', 'public'),
  ('00000000-0000-0000-0000-00000000000b', 'bobby', 'Bob', 'public'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol', 'public'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave', 'public'),
  ('00000000-0000-0000-0000-00000000000e', 'eddie', 'Ed', 'public');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'House', '00000000-0000-0000-0000-00000000000a', 'HHHHHH');
insert into public.group_members (group_id, user_id, role)
select '10000000-0000-0000-0000-000000000001', id, case username when 'alice' then 'owner' when 'bobby' then 'admin' else 'member' end from public.profiles;
insert into public.group_follows (group_id, user_id) select '10000000-0000-0000-0000-000000000001', id from public.profiles on conflict do nothing;
insert into public.group_guests (id, group_id, display_name) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Gus');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated')::text, true);
end;
$$;
-- A poker night run by p_host: everyone buys in for $50. A null result means still playing.
create function pg_temp.night(p_n int, p_host text, p_live boolean, p_at timestamptz, p_results jsonb) returns void language plpgsql as $$
declare
  v_id uuid := ('20000000-0000-0000-0000-00000000000' || p_n)::uuid;
  v_player uuid;
  r record;
begin
  insert into public.sessions (id, group_id, owner_id, created_by, status, started_at, ended_at)
  values (v_id, '10000000-0000-0000-0000-000000000001', ('00000000-0000-0000-0000-00000000000' || p_host)::uuid, ('00000000-0000-0000-0000-00000000000' || p_host)::uuid,
          case when p_live then 'live' else 'ended' end, p_at, case when not p_live then p_at + interval '3 hours' end);
  for r in select p.id, coalesce(p.display_name, 'Gus') as name, case when p.id is null then '30000000-0000-0000-0000-000000000001'::uuid end as guest, e.value::bigint as cents
             from jsonb_each_text(p_results) e left join public.profiles p on p.username = e.key loop
    insert into public.session_players (session_id, user_id, guest_id, display_name, is_live, cash_out_cents, log)
    values (v_id, r.id, r.guest, r.name, p_live, case when not p_live then 5000 + r.cents end, 'note by ' || r.name) returning id into v_player;
    insert into public.buy_ins (session_id, player_id, amount_cents, approved) values (v_id, v_player, 5000, true);
    insert into public.poker_edits (session_id, player_id, kind, old_cents, new_cents, edited_by_name) values (v_id, v_player, 'cash_out_changed', 1, 2, 'Alice');
    if not p_live then
      insert into public.session_results (session_id, player_id, game_kind, result_cents) values (v_id, v_player, 'poker_cash', r.cents);
    end if;
  end loop;
end;
$$;
create function pg_temp.line(p_players jsonb, p_name text) returns jsonb language sql as $$
  select p from jsonb_array_elements(p_players) p where coalesce(p ->> 'name', p ->> 'display_name') = p_name;
$$;
create function pg_temp.post(p_n int) returns jsonb language sql as $$
  select f -> 'players' from jsonb_array_elements(public.feed()) f where f ->> 'key' = 'group:20000000-0000-0000-0000-00000000000' || p_n || ':';
$$;
create function pg_temp.seats(p_n int) returns jsonb language sql as $$
  select public.session_seats(('20000000-0000-0000-0000-00000000000' || p_n)::uuid) -> 'seats';
$$;
create function pg_temp.board() returns jsonb language sql as $$ select public.group_board('10000000-0000-0000-0000-000000000001'); $$;
create function pg_temp.set_view(p_view text) returns void language sql as $$ select public.set_member_view('10000000-0000-0000-0000-000000000001', p_view); $$;
-- How many rows you can read of each table with numbers in it, for a night.
create function pg_temp.rows(p_n int) returns int[] language sql as $$
  with s as (select ('20000000-0000-0000-0000-00000000000' || p_n)::uuid as id)
  select array[(select count(*)::int from public.session_players, s where session_id = s.id), (select count(*)::int from public.session_results, s where session_id = s.id),
               (select count(*)::int from public.buy_ins, s where session_id = s.id), (select count(*)::int from public.poker_edits, s where session_id = s.id)];
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- Nights 1 to 3 are Alice's, night 4 is Carol's, and night 5 is live.
select pg_temp.night(1, 'a', false, now() - interval '9 days', '{"carol": 3000, "dave": -1000, "eddie": -2500, "gus": 500}');
select pg_temp.night(2, 'a', false, now() - interval '8 days', '{"carol": 1000, "dave": -400, "eddie": -600}');
select pg_temp.night(3, 'a', false, now() - interval '7 days', '{"carol": -200, "dave": 700, "eddie": -500}');
select pg_temp.night(4, 'c', false, now() - interval '6 days', '{"carol": 100, "dave": 300, "eddie": -400}');
select pg_temp.night(5, 'a', true, now() - interval '1 hour', '{"dave": 0, "eddie": 0}');
insert into public.sessions (id, group_id, owner_id, created_by, game_kind, status, started_at, ended_at) values
  ('20000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', null, '00000000-0000-0000-0000-00000000000a', 'flips', 'ended', now() - interval '5 days', now() - interval '5 days');
insert into public.session_players (id, session_id, user_id, display_name, is_live) values
  ('40000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000d', 'Dave', false),
  ('40000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000e', 'Ed', false);
insert into public.flip_logs values ('20000000-0000-0000-0000-000000000006', 1000, '40000000-0000-0000-0000-000000000001');

-- The setting.
select pg_temp.act_as('a');
select throws_ok($$ select pg_temp.set_view('ranks') $$, 'P0001', 'invalid_setting', 'only a discreet group can hide numbers from members');
select public.set_group_visibility('10000000-0000-0000-0000-000000000001', 'discreet');
select pg_temp.act_as('d');
select is(pg_temp.rows(1), array[4,4,4,4], 'a discreet group starts with members seeing everything');
select is(pg_temp.board() ->> 'view', 'full', 'and says so');
select throws_ok($$ select pg_temp.set_view('own') $$, 'P0001', 'not_allowed', 'a member cannot change it');
select pg_temp.act_as('b');
select throws_ok($$ select pg_temp.set_view('own') $$, 'P0001', 'not_allowed', 'nor can an admin');
select pg_temp.act_as('a');
select throws_ok($$ select pg_temp.set_view('some') $$, 'P0001', 'invalid_setting', 'it has to be one of the three');
select pg_temp.set_view('ranks');

-- Ranks only.
select pg_temp.act_as('d');
select is(pg_temp.rows(1), array[1,1,1,1], 'ranks: a member reads only their own seat, result, buy-ins and changes');
select is(pg_temp.rows(5), array[1,0,1,1], 'and the same in a live game');
select is((select count(*)::int from public.flip_logs), 0, 'a flip''s price and winner stay hidden');
select is(public.session_seats('20000000-0000-0000-0000-000000000001') ->> 'view', 'ranks', 'the table says what you see');
select is((select array_agg(x ->> 'display_name' || (x ->> 'place') order by x ->> 'place') from jsonb_array_elements(pg_temp.seats(1)) x), array['Carol1','Gus2','Dave3','Ed4'], 'everyone at the table shows with their place');
select is(pg_temp.line(pg_temp.seats(1), 'Carol') ->> 'cash_out_cents', null, 'without their cash-out');
select is(pg_temp.line(pg_temp.seats(1), 'Dave') ->> 'cash_out_cents', '4000', 'yours is there');
select is(pg_temp.line(pg_temp.seats(5), 'Ed') ->> 'place', null, 'nobody has a place while the game is on');
select is(pg_temp.line(pg_temp.post(1), 'Carol') - 'photos' - 'title' - 'avatar',
  '{"userId": "00000000-0000-0000-0000-00000000000c", "name": "Carol", "username": "carol", "results": {}, "details": {}, "log": "note by Carol", "place": 1, "statsHidden": "inside"}'::jsonb,
  'the feed shows who, their note and their place, with no numbers');
select is(pg_temp.line(pg_temp.post(1), 'Dave') -> 'results', '{"poker_cash": -1000}'::jsonb, 'and your own result');
select is(pg_temp.line(pg_temp.post(1), 'Dave') ->> 'place', '3', 'with your place');
select is((select count(*)::int from jsonb_array_elements(public.profile_sessions('00000000-0000-0000-0000-00000000000d')) s, jsonb_array_elements(s -> 'others') o where o -> 'results' <> '{}'), 0, 'your own profile leaves the others'' results out too');
select is((select jsonb_agg(jsonb_build_array(r ->> 'name', r -> 'place', r -> 'cents', r -> 'results')) from jsonb_array_elements(pg_temp.board() -> 'rows') r),
  '[["Carol", 1, null, {}], ["Gus", 2, null, {}], ["Dave", 3, -400, {"poker_cash": -400}], ["Ed", 4, null, {}]]'::jsonb, 'the leaderboard has places, and only your own amount');
select is((select jsonb_agg(m -> 'kind') from jsonb_array_elements(public.group_moments('10000000-0000-0000-0000-000000000001')) m), '["rivalry"]'::jsonb, 'of the moments, only the rivalry stays: it''s just who finished ahead');
select is((select count(*)::int from public.group_leaderboard('10000000-0000-0000-0000-000000000001') where result_cents is not null), 1, 'the members list has only your total');
select is((select count(distinct person_key)::int from public.group_bankroll_series('10000000-0000-0000-0000-000000000001')), 1, 'the graph has only your line');
select is((select count(*)::int from public.rivals()) + (select count(*)::int from public.guest_rivals()), 0, 'head to head leaves these nights out: a margin gives a result away');
select is((select count(*)::int from public.rivalry_sessions('00000000-0000-0000-0000-00000000000c')), 0, 'night by night as well');
select throws_ok($$ select * from public.member_history('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c') $$, 'P0001', 'not_allowed', 'no one else''s history');
select throws_ok($$ select * from public.member_history('10000000-0000-0000-0000-000000000001', null, '30000000-0000-0000-0000-000000000001') $$, 'P0001', 'not_allowed', 'nor a guest''s');
select is((select count(*)::int from public.member_history('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d')), 5, 'your own is all there');
select is((select array[(select count(*)::int from public.my_guests() where result_cents is null), (select count(*)::int from public.guest_sessions('30000000-0000-0000-0000-000000000001') where result_cents is null)]), array[1,1], 'guests show without results');

-- Whoever runs a night sees all of it, and only it.
select pg_temp.act_as('c');
select is(pg_temp.rows(4), array[3,3,3,3], 'the host of a night sees everyone''s numbers in it');
select is(pg_temp.rows(1), array[1,1,1,1], 'but not in someone else''s');
select is(pg_temp.line(pg_temp.post(4), 'Dave') -> 'results', '{"poker_cash": 300}'::jsonb, 'in the feed too');
select is((select sessions from public.rivals() where username = 'dave'), 1, 'and head to head counts that night');
select pg_temp.act_as('b');
select is(pg_temp.rows(1), array[4,4,4,4], 'an admin sees everything');
select pg_temp.act_as('a');
select is(pg_temp.rows(5), array[2,0,2,2], 'and so does the owner');
select is((select count(*)::int from public.flip_logs), 1, 'flips included');
select is((select result_cents from public.my_guests()), 500::bigint, 'and guests');
reset role;
insert into public.session_cohosts (session_id, user_id) values ('20000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000d');
select pg_temp.act_as('d');
select is(pg_temp.rows(5), array[2,0,2,2], 'a co-host sees the night they help run');

-- Just your own numbers.
select pg_temp.act_as('a');
select pg_temp.set_view('own');
select pg_temp.act_as('e');
select is((select count(*)::int from jsonb_array_elements(pg_temp.seats(1)) x where x ->> 'place' is not null), 0, 'own: no places at the table');
select is(jsonb_array_length(pg_temp.seats(1)), 4, 'but you still see who played');
select ok(not (pg_temp.line(pg_temp.post(1), 'Carol') ? 'place'), 'none in the feed');
select is((select jsonb_agg(jsonb_build_array(r ->> 'name', r -> 'place', r -> 'cents', r -> 'move')) from jsonb_array_elements(pg_temp.board() -> 'rows') r), '[["Ed", null, -4000, null]]'::jsonb, 'the leaderboard is just you, without a place');
select is(public.group_moments('10000000-0000-0000-0000-000000000001'), '[]'::jsonb, 'no moments');
select pg_temp.act_as('a');
select public.save_season('10000000-0000-0000-0000-000000000001', 'Winter', (now() - interval '30 days')::date, (now() + interval '30 days')::date, 'UTC');
select is((select leader from public.group_seasons('10000000-0000-0000-0000-000000000001')), 'Carol', 'the owner sees who leads a season');
select pg_temp.act_as('e');
select is((select leader from public.group_seasons('10000000-0000-0000-0000-000000000001')), null, 'a member doesn''t');

-- Leaving doesn't open it up, and neither does being an outsider.
reset role;
delete from public.group_members where user_id = '00000000-0000-0000-0000-00000000000e';
select pg_temp.act_as('e');
select is((select count(*)::int from jsonb_array_elements(public.profile_sessions('00000000-0000-0000-0000-00000000000e')) s, jsonb_array_elements(s -> 'others') o where o -> 'results' <> '{}'), 0, 'someone who left still can''t see the others'' results');
select throws_ok($$ select public.session_seats('20000000-0000-0000-0000-000000000001') $$, 'P0001', 'not_allowed', 'or the table');

-- Any other kind of group shows everything again.
select pg_temp.act_as('a');
select public.set_group_visibility('10000000-0000-0000-0000-000000000001', 'private');
select pg_temp.act_as('d');
select is(pg_temp.rows(1), array[4,4,4,4], 'going private shows members everything again');

select * from finish();
rollback;
