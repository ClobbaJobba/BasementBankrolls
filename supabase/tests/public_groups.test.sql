-- Public groups, seasons, and who sees what.
begin;
create extension if not exists pgtap with schema extensions;
select plan(64);

-- Alice hosts House with Bob (private), Carol, Dave and Ed (all public but Bob). Fran and Gil
-- are strangers; Gil is blocked by Carol. Hal is banned.
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || c)::uuid, c || '@test.local' from unnest(array['a','b','c','d','e','f','1','2']) c;
insert into public.profiles (id, username, display_name, visibility) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice', 'public'),
  ('00000000-0000-0000-0000-00000000000b', 'bobby', 'Bob Smith', 'private'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol', 'public'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave', 'public'),
  ('00000000-0000-0000-0000-00000000000e', 'eddie', 'Ed', 'public'),
  ('00000000-0000-0000-0000-00000000000f', 'fran', 'Fran', 'private'),
  ('00000000-0000-0000-0000-000000000001', 'gil', 'Gil', 'private'),
  ('00000000-0000-0000-0000-000000000002', 'hal', 'Hal', 'private');
insert into public.groups (id, name, owner_id, invite_token, description) values
  ('10000000-0000-0000-0000-000000000001', 'House', '00000000-0000-0000-0000-00000000000a', 'HHHHHH', 'Thursdays.');
insert into public.group_members (group_id, user_id, role)
select '10000000-0000-0000-0000-000000000001', id, case username when 'alice' then 'owner' else 'member' end
  from public.profiles where username in ('alice', 'bobby', 'carol', 'dave', 'eddie');
insert into public.group_bans (group_id, user_id) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002');
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000000001');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated')::text, true);
end;
$$;
-- A finished night: usernames and their results.
create function pg_temp.night(p_n int, p_at timestamptz, p_results jsonb) returns void language plpgsql as $$
declare
  v_id uuid := ('20000000-0000-0000-0000-00000000000' || p_n)::uuid;
  v_player uuid;
  r record;
begin
  insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at)
  values (v_id, '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', p_at, p_at + interval '3 hours');
  for r in select p.id, p.display_name, e.value::bigint as cents from jsonb_each_text(p_results) e join public.profiles p on p.username = e.key loop
    insert into public.session_players (session_id, user_id, display_name, is_live, cash_out_cents, log)
    values (v_id, r.id, r.display_name, false, 5000 + r.cents, 'note by ' || r.display_name) returning id into v_player;
    insert into public.session_results (session_id, player_id, game_kind, result_cents) values (v_id, v_player, 'poker_cash', r.cents);
  end loop;
end;
$$;
create function pg_temp.post(p_feed jsonb, p_n int) returns jsonb language sql as $$
  select f from jsonb_array_elements(p_feed) f where f ->> 'key' = 'group:20000000-0000-0000-0000-00000000000' || p_n || ':';
$$;
create function pg_temp.line(p_post jsonb, p_username text) returns jsonb language sql as $$
  select p from jsonb_array_elements(p_post -> 'players') p where p ->> 'username' = p_username;
$$;
create function pg_temp.page_feed() returns jsonb language sql as $$
  select public.feed(null, 20, 'sessions', null, '{"groupIds":["10000000-0000-0000-0000-000000000001"]}');
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- Night 1 is before the group goes public.
select pg_temp.night(1, now() - interval '30 days', '{"alice":1000,"bobby":-1000}');

-- 1. Private (as before) ---------------------------------------------------------------------------
select pg_temp.act_as('f');
select throws_ok($$ select public.group_page('10000000-0000-0000-0000-000000000001') $$, 'P0001', 'not_found', 'a private group has no page for outsiders');
select throws_ok($$ select public.follow_group('10000000-0000-0000-0000-000000000001', true) $$, 'P0001', 'not_found', 'or followers');
select is((select count(*)::int from public.search_groups('house')), 0, 'and is not in search');
select is(public.group_from_code('hhh-hhh') ->> 'description', 'Thursdays.', 'an invite code shows its bio');
select is(public.group_from_code('HHHHHH') ->> 'host', 'Alice', 'and its host');
select pg_temp.act_as('2');
select throws_ok($$ select public.group_from_code('HHHHHH') $$, 'P0001', 'invalid_invite', 'a code does nothing for someone banned');

-- 2. Going public ----------------------------------------------------------------------------------
select pg_temp.act_as('b');
select throws_ok($$ select public.set_group_visibility('10000000-0000-0000-0000-000000000001', 'public') $$, 'P0001', 'not_allowed', 'only the owner makes a group public');
select pg_temp.act_as('a');
select throws_ok($$ select public.set_group_visibility('10000000-0000-0000-0000-000000000001', 'open') $$, 'P0001', 'invalid_setting', 'a visibility has to be one of the three');
select public.set_group_visibility('10000000-0000-0000-0000-000000000001', 'public');
select isnt((select public_seen_at from public.group_members where user_id = '00000000-0000-0000-0000-00000000000a'), null, 'the owner already knows');
select pg_temp.act_as('b');
select is((select public_seen_at from public.group_members where user_id = '00000000-0000-0000-0000-00000000000b'), null, 'everyone else is still to be told');
select public.public_group_seen('10000000-0000-0000-0000-000000000001');
select isnt((select public_seen_at from public.group_members where user_id = '00000000-0000-0000-0000-00000000000b'), null, 'until they have seen it');

-- It went public 20 days ago. Night 2: Bob is the only hidden one. Night 3: without Bob.
reset role;
update public.groups set public_since = now() - interval '20 days';
select pg_temp.night(2, now() - interval '10 days', '{"alice":3000,"bobby":-2500,"carol":1000,"dave":500,"eddie":-2000}');
select pg_temp.night(3, now() - interval '3 days', '{"alice":-1000,"carol":2000,"dave":-1000}');
insert into public.sessions (id, group_id, owner_id, status, started_at) values
  ('20000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'live', now());

select pg_temp.act_as('f');
select is((public.group_page('10000000-0000-0000-0000-000000000001') ->> 'nights')::int, 2, 'the page counts nights since it went public');
select is((select string_agg(f ->> 'key', ',') from jsonb_array_elements(pg_temp.page_feed()) f),
          'group:20000000-0000-0000-0000-000000000003:,group:20000000-0000-0000-0000-000000000002:', 'and shows those, not older or live ones');
select is(pg_temp.post(pg_temp.page_feed(), 3) ->> 'sessionId', null, 'without opening the session itself');
select is((select count(*)::int from public.sessions), 0, 'outsiders still read no sessions directly');
select is((select count(*)::int from public.session_players), 0, 'or seats');

-- 3. One private player: the top three --------------------------------------------------------------
select is(pg_temp.line(pg_temp.post(pg_temp.page_feed(), 2), 'bobby') ->> 'name', '@bobby', 'a private player goes by username');
select is(pg_temp.line(pg_temp.post(pg_temp.page_feed(), 2), 'bobby') -> 'results', '{}'::jsonb, 'with no result');
select is(pg_temp.line(pg_temp.post(pg_temp.page_feed(), 2), 'bobby') -> 'details', '{}'::jsonb, 'or buy-in');
select is(pg_temp.line(pg_temp.post(pg_temp.page_feed(), 2), 'bobby') ->> 'statsHidden', 'private', 'marked as private');
select is(pg_temp.line(pg_temp.post(pg_temp.page_feed(), 2), 'bobby') ->> 'log', 'note by Bob Smith', 'but their note stays');
select is(pg_temp.line(pg_temp.post(pg_temp.page_feed(), 2), 'dave') -> 'results', '{"poker_cash": 500}'::jsonb, 'third place shows');
select is(pg_temp.line(pg_temp.post(pg_temp.page_feed(), 2), 'eddie') ->> 'statsHidden', 'top', 'fourth does not, or Bob could be worked out');
select is(pg_temp.line(pg_temp.post(pg_temp.page_feed(), 3), 'dave') -> 'results', '{"poker_cash": -1000}'::jsonb, 'a night without private players shows in full');
select is(public.group_board('10000000-0000-0000-0000-000000000001') ->> 'topOnly', 'true', 'the leaderboard is top three only too');
select is((select string_agg((r ->> 'name') || ' ' || (r ->> 'cents'), ', ') from jsonb_array_elements(public.group_board('10000000-0000-0000-0000-000000000001') -> 'rows') r),
          'Carol 3000, Alice 2000, Dave -500', 'with the right totals');
select is((select string_agg(r ->> 'username', ',') from jsonb_array_elements(public.group_board('10000000-0000-0000-0000-000000000001') -> 'hidden') r), 'bobby', 'and private players listed apart');
select is(public.group_board('10000000-0000-0000-0000-000000000001', now() - interval '5 days') ->> 'topOnly', 'false', 'a stretch without private players shows everyone');
select is((select (r ->> 'move')::int from jsonb_array_elements(public.group_board('10000000-0000-0000-0000-000000000001') -> 'rows') r where r ->> 'name' = 'Carol'), 1, 'Carol went up one');

select pg_temp.act_as('d');
select is(jsonb_array_length(public.group_board('10000000-0000-0000-0000-000000000001') -> 'rows'), 5, 'members see everyone');
select is((select r ->> 'name' from jsonb_array_elements(public.group_board('10000000-0000-0000-0000-000000000001') -> 'rows') r where r ->> 'username' = 'bobby'), 'Bob Smith', 'by name');
select is((public.group_page('10000000-0000-0000-0000-000000000001') ->> 'nights')::int, 3, 'and every night');

-- Dave keeps the group off his profile: two hidden, so everyone else shows.
select public.set_group_on_profile('10000000-0000-0000-0000-000000000001', false);
select pg_temp.act_as('f');
select is(pg_temp.line(pg_temp.post(pg_temp.page_feed(), 2), 'dave') ->> 'statsHidden', 'private', 'keeping a group off your profile hides you on its page');
select is(pg_temp.line(pg_temp.post(pg_temp.page_feed(), 2), 'eddie') -> 'results', '{"poker_cash": -2000}'::jsonb, 'with two hidden, the rest show in full');
select is((select count(*)::int from public.profile_totals('00000000-0000-0000-0000-00000000000d')), 0, 'and leaves their totals');
select is((select count(*)::int from public.profile_results('00000000-0000-0000-0000-00000000000d')), 0, 'their results');
select is(jsonb_array_length(public.profile_sessions('00000000-0000-0000-0000-00000000000d')), 0, 'and their sessions');
select pg_temp.act_as('d');
select is((select count(*)::int from public.profile_results('00000000-0000-0000-0000-00000000000d')), 2, 'your own numbers stay whole');
select public.set_group_on_profile('10000000-0000-0000-0000-000000000001', true);

-- 4. Blocks and bans ---------------------------------------------------------------------------------
select pg_temp.act_as('2');
select throws_ok($$ select public.group_page('10000000-0000-0000-0000-000000000001') $$, 'P0001', 'not_found', 'someone banned cannot open the page');
select pg_temp.act_as('1');
select is((select string_agg(r ->> 'name', ',') from jsonb_array_elements(public.group_board('10000000-0000-0000-0000-000000000001', now() - interval '5 days') -> 'hidden') r), 'Unknown player', 'a player who blocked you has no name');
select is((select r ->> 'userId' from jsonb_array_elements(public.group_board('10000000-0000-0000-0000-000000000001', now() - interval '5 days') -> 'hidden') r), null, 'or profile');

-- 5. Following and comments ----------------------------------------------------------------------------
select pg_temp.act_as('f');
select throws_ok($$ select public.add_post_comment('group:20000000-0000-0000-0000-000000000003:', 'nice') $$, 'P0001', 'follow_to_comment', 'you follow a group to comment');
select is(jsonb_array_length(public.feed(null, 20, 'sessions')), 0, 'its nights are not in your feed yet');
select public.follow_group('10000000-0000-0000-0000-000000000001', true);
select is(jsonb_array_length(public.feed(null, 20, 'sessions')), 2, 'following puts them there');
select lives_ok($$ select public.add_post_comment('group:20000000-0000-0000-0000-000000000003:', 'nice') $$, 'and lets you comment');
select is((public.group_page('10000000-0000-0000-0000-000000000001') ->> 'followers')::int, 1, 'followers are counted apart from members');
select pg_temp.act_as('b');
select public.add_post_comment('group:20000000-0000-0000-0000-000000000003:', 'I was there');
select pg_temp.act_as('f');
select is((select string_agg((c ->> 'name') || ':' || (c ->> 'isMember'), ', ') from jsonb_array_elements(public.post_comments('group:20000000-0000-0000-0000-000000000003:')) c),
          'bobby:true, Fran:false', 'members come first, and private ones go by username');
select is((select public.toggle_comment_like((c ->> 'id')::uuid) ->> 'likes' from jsonb_array_elements(public.post_comments('group:20000000-0000-0000-0000-000000000003:')) c limit 1), '1', 'comments can be liked');

select is(public.profile_view('00000000-0000-0000-0000-00000000000b') ->> 'displayName', 'bobby', 'a private profile keeps its display name from strangers');
select is((select display_name from public.search_users('bobby')), 'bobby', 'in search too');
select pg_temp.act_as('c');
select is(public.profile_view('00000000-0000-0000-0000-00000000000b') ->> 'displayName', 'Bob Smith', 'but not from people in a group with them');
select pg_temp.act_as('f');

-- 6. Asking to join ------------------------------------------------------------------------------------
select lives_ok($$ select public.ask_to_join('10000000-0000-0000-0000-000000000001') $$, 'anyone can ask to join');
select throws_ok($$ select public.set_ask_to_join('10000000-0000-0000-0000-000000000001', false) $$, 'P0001', 'not_allowed', 'only owners and admins turn that off');
select pg_temp.act_as('a');
select public.set_ask_to_join('10000000-0000-0000-0000-000000000001', false);
select pg_temp.act_as('1');
select throws_ok($$ select public.ask_to_join('10000000-0000-0000-0000-000000000001') $$, 'P0001', 'code_only', 'then the page takes no requests');
select is((select status from public.request_to_join('HHHHHH')), 'requested', 'but the code still works');

-- 7. Seasons -------------------------------------------------------------------------------------------
select throws_ok($$ select public.save_season('10000000-0000-0000-0000-000000000001', 'Winter', '2027-01-01', '2027-03-01', 'America/Los_Angeles') $$, 'P0001', 'not_allowed', 'members and strangers make no seasons');
select pg_temp.act_as('a');
select lives_ok(format($$ select public.save_season('10000000-0000-0000-0000-000000000001', 'Winter', %L, %L, 'America/Los_Angeles') $$, current_date - 5, current_date + 30), 'owners do');
select throws_ok(format($$ select public.save_season('10000000-0000-0000-0000-000000000001', 'Spring', %L, %L, 'America/Los_Angeles') $$, current_date + 30, current_date + 60), 'P0001', 'season_overlaps', 'seasons cannot share a day');
select throws_ok(format($$ select public.save_season('10000000-0000-0000-0000-000000000001', 'Spring', %L, %L, 'Nowhere') $$, current_date + 31, current_date + 60), 'P0001', 'invalid_dates', 'or a made-up time zone');
select pg_temp.act_as('f');
select is((select name || ' ' || nights || ' ' || leader from public.group_seasons('10000000-0000-0000-0000-000000000001')), 'Winter 1 Carol', 'a season has its nights and leader');

-- 8. Going more private --------------------------------------------------------------------------------
select pg_temp.act_as('a');
select public.set_group_visibility('10000000-0000-0000-0000-000000000001', 'discreet');
select pg_temp.act_as('f');
select throws_ok($$ select public.group_page('10000000-0000-0000-0000-000000000001') $$, 'P0001', 'not_found', 'a discreet group is gone straight away');
select is(jsonb_array_length(public.feed(null, 20, 'all')), 0, 'from followers'' feeds');
select is((select count(*)::int from public.profile_results('00000000-0000-0000-0000-00000000000c')), 0, 'and from public players'' profiles');
select pg_temp.act_as('c');
select is((select count(*)::int from public.profile_results('00000000-0000-0000-0000-00000000000c')), 2, 'but not from your own');

select * from finish();
rollback;
