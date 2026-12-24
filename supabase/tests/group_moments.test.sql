-- The moments on a group's Highlights: recent rivalry, comeback season and running hot.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

-- Alice hosts House, public for a year, with Bob, Carol, Dave (all public). Pia is private. Fran is a stranger.
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || c)::uuid, c || '@test.local' from unnest(array['a','b','c','d','e','f']) c;
insert into public.profiles (id, username, display_name, visibility) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice', 'public'),
  ('00000000-0000-0000-0000-00000000000b', 'bobby', 'Bob', 'public'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol', 'public'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave', 'public'),
  ('00000000-0000-0000-0000-00000000000e', 'pia', 'Pia Real', 'private'),
  ('00000000-0000-0000-0000-00000000000f', 'fran', 'Fran', 'public');
insert into public.groups (id, name, owner_id, invite_token, visibility, public_since) values
  ('10000000-0000-0000-0000-000000000001', 'House', '00000000-0000-0000-0000-00000000000a', 'HHHHHH', 'public', now() - interval '1 year');
insert into public.group_members (group_id, user_id, role)
select '10000000-0000-0000-0000-000000000001', id, case username when 'alice' then 'owner' else 'member' end from public.profiles where username <> 'fran';

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || p_user, 'role', 'authenticated')::text, true);
end;
$$;
-- A finished night this many days ago: usernames and their results.
create function pg_temp.night(p_days int, p_results jsonb) returns void language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
  v_player uuid;
  r record;
begin
  insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at)
  values (v_id, '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', now() - make_interval(days => p_days), now() - make_interval(days => p_days) + interval '3 hours');
  for r in select p.id, p.display_name, e.value::bigint as cents from jsonb_each_text(p_results) e join public.profiles p on p.username = e.key loop
    insert into public.session_players (session_id, user_id, display_name, is_live) values (v_id, r.id, r.display_name, false) returning id into v_player;
    insert into public.session_results (session_id, player_id, game_kind, result_cents) values (v_id, v_player, 'poker_cash', r.cents);
  end loop;
end;
$$;
create function pg_temp.clear() returns void language sql as $$ delete from public.sessions; $$;
create function pg_temp.moments(p_from_days int default null) returns jsonb language sql as $$
  select public.group_moments('10000000-0000-0000-0000-000000000001', now() - make_interval(days => p_from_days), null);
$$;
create function pg_temp.kinds(p jsonb) returns text language sql as $$ select string_agg(m ->> 'kind', ',') from jsonb_array_elements(p) m; $$;
create function pg_temp.card(p jsonb, p_kind text) returns jsonb language sql as $$ select m from jsonb_array_elements(p) m where m ->> 'kind' = p_kind; $$;
grant execute on all functions in schema pg_temp to authenticated;

select pg_temp.act_as('a');
select is(pg_temp.moments(), '[]'::jsonb, 'nothing yet, nothing to show');
reset role;

-- Carol drops to -80, then climbs to +50. Dave wins the last three. Bob loses.
select pg_temp.night(60, '{"carol": -5000, "bobby": 6000, "dave": -1000}');
select pg_temp.night(50, '{"carol": -3000, "bobby": 3500, "dave": -500}');
select pg_temp.night(20, '{"carol": 6000, "bobby": -7000, "dave": 1000}');
select pg_temp.night(10, '{"carol": 7000, "bobby": -9000, "dave": 2000}');
select pg_temp.night(5, '{"bobby": -300, "dave": 300}');

select pg_temp.act_as('a');
select is(pg_temp.kinds(pg_temp.moments()), 'rivalry,comeback,hot', 'all three, in order');
select is(pg_temp.card(pg_temp.moments(), 'rivalry') -> 'nights', '5'::jsonb, 'the rivalry is the pair with the most nights');
select is((select array_agg(case r ->> 'winner' when '00000000-0000-0000-0000-00000000000b' then 'Bob' else 'Dave' end) from jsonb_array_elements(pg_temp.card(pg_temp.moments(), 'rivalry') -> 'results') r),
  array['Bob', 'Bob', 'Dave', 'Dave', 'Dave'], 'with who finished ahead each night, oldest first');
select is(pg_temp.card(pg_temp.moments(), 'comeback') - 'player' - 'lowAt',
  '{"kind": "comeback", "lowCents": -8000, "nowCents": 5000, "place": 1, "nightsSince": 2, "line": [-5000, -8000, -2000, 5000], "inSpan": false}'::jsonb, 'Carol''s climb from her lowest');
select is(pg_temp.card(pg_temp.moments(), 'comeback') -> 'player' ->> 'name', 'Carol', 'by name');
select is(pg_temp.card(pg_temp.moments(), 'hot') #>> '{player,name}', 'Dave', 'Dave is running hot');
select is(pg_temp.card(pg_temp.moments(), 'hot') -> 'wins', '3'::jsonb, 'three in a row');
select is(pg_temp.card(pg_temp.moments(), 'hot') -> 'wonCents', '3300'::jsonb, 'and what they won in them');
select is((select array_agg((n ->> 'cents')::int) from jsonb_array_elements(pg_temp.card(pg_temp.moments(), 'hot') -> 'nights') n), array[-500, 1000, 2000, 300], 'the night before the run is there too');

-- A season that started 25 days ago: Bob and Dave have three nights in it, nobody came back in it.
select is(pg_temp.card(pg_temp.moments(25), 'rivalry') -> 'nights', '3'::jsonb, 'a season counts its own nights');
select is(pg_temp.card(pg_temp.moments(25), 'rivalry') -> 'inSpan', 'true'::jsonb, 'and says so');
select is(pg_temp.card(pg_temp.moments(25), 'comeback') -> 'inSpan', 'false'::jsonb, 'with none this season, the all-time one shows');
select is(pg_temp.card(pg_temp.moments(7), 'hot') -> 'wins', '3'::jsonb, 'a run carries over from the season before');

-- A follower sees the same, until one private player is in the way.
select pg_temp.act_as('f');
select is(pg_temp.kinds(pg_temp.moments()), 'rivalry,comeback,hot', 'someone outside a public group sees them too');
reset role;
select pg_temp.night(2, '{"pia": 9000, "carol": -4000, "bobby": -5500, "dave": 500}');
select pg_temp.act_as('f');
select is(pg_temp.kinds(pg_temp.moments()), 'rivalry', 'a night with one private player gives nobody''s amounts away');
select is(pg_temp.card(pg_temp.moments(), 'rivalry') -> 'nights', '5'::jsonb, 'or who beat whom in it');
select pg_temp.act_as('a');
select is(pg_temp.card(pg_temp.moments(), 'hot') -> 'wins', '4'::jsonb, 'members still see it all');
reset role;
select pg_temp.night(1, '{"pia": 9000, "bobby": -9000}');
select pg_temp.night(1, '{"pia": 9000, "bobby": -9000}');
select pg_temp.act_as('a');
select is(pg_temp.card(pg_temp.moments(), 'hot') #>> '{player,name}', 'Dave', 'four in a row beats three');
select pg_temp.act_as('f');
select ok(strpos(pg_temp.moments()::text, 'pia') = 0, 'a private player is never on one for a follower');

-- What ends each one.
reset role;
select pg_temp.clear();
select pg_temp.night(40, '{"dave": 500, "bobby": -500}');
select pg_temp.night(39, '{"dave": 500, "bobby": -500}');
select pg_temp.night(38, '{"dave": 500, "bobby": -500}');
select pg_temp.act_as('a');
select is(pg_temp.moments(), '[]'::jsonb, 'nothing from more than 30 days ago');
reset role;
select pg_temp.night(3, '{"dave": -100, "bobby": 100}');
select pg_temp.act_as('a');
select is(pg_temp.kinds(pg_temp.moments()), 'rivalry', 'a losing night ends a run, and Bob is still in the red');
reset role;
select pg_temp.night(1, '{"dave": -9000, "bobby": 1400}');
select pg_temp.act_as('a');
select is(pg_temp.card(pg_temp.moments(), 'comeback'), null, 'back to even isn''t above it');

select throws_ok($$ select public.group_moments('10000000-0000-0000-0000-000000000009') $$, 'P0001', 'not_found', 'only a group you can open');
select * from finish();
rollback;
