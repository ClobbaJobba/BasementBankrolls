-- One post per session: a group session is one group post, wherever it shows.
begin;
create extension if not exists pgtap with schema extensions;

select plan(15);

-- Alice, Bob and Carol play Friday. Dave isn't in Friday: he's friends with Alice and Bob.
-- Erin is a stranger; Carol's profile is public. Alice also has a personal log.
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || c)::uuid, c || '@test.local' from unnest(array['a','b','c','d','e']) c;
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave'),
  ('00000000-0000-0000-0000-00000000000e', 'erin', 'Erin');
insert into public.friendships (user_a, user_b) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000d'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000d');
insert into public.groups (id, name, owner_id, invite_token, is_personal) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1', false),
  ('10000000-0000-0000-0000-000000000002', 'Alice''s logs', '00000000-0000-0000-0000-00000000000a', 't2', true);
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'owner');
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-01 20:00Z', '2026-12-02 01:00Z'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-03 20:00Z', '2026-12-03 23:00Z');
insert into public.session_players (id, session_id, user_id, display_name, is_live, cash_out_cents, log, created_at) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alice', false, 3000, 'Ran hot', '2026-12-01 20:00Z'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Bob', false, 1000, 'Card dead', '2026-12-01 20:01Z'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'Carol', false, 2000, 'Even', '2026-12-01 20:02Z'),
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Alice', false, 500, null, '2026-12-03 20:00Z');
insert into public.session_results (session_id, player_id, game_kind, result_cents) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', 1000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'poker_cash', -1000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003', 'poker_cash', 0),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000004', 'poker_cash', -500);
update public.profiles set visibility = 'public' where id = '00000000-0000-0000-0000-00000000000c';

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.friday(p_feed jsonb) returns jsonb language sql as $$
  select f from jsonb_array_elements(p_feed) f where f ->> 'key' = 'group:20000000-0000-0000-0000-000000000001:';
$$;
create function pg_temp.names(p_post jsonb) returns text language sql as $$
  select string_agg(p ->> 'name', ', ' order by n) from jsonb_array_elements(p_post -> 'players') with ordinality as x(p, n);
$$;

-- Dave has two friends at Friday: one post, not one each.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from jsonb_array_elements(public.feed(null, 20, 'people')) f where f ->> 'key' like '%20000000-0000-0000-0000-000000000001%'),
          1, 'two friends at one session make one post');
select is((select count(*)::int from jsonb_array_elements(public.feed(null, 20, 'all')) f where f ->> 'key' like '%20000000-0000-0000-0000-000000000001%'),
          1, 'in All too');
select is(pg_temp.names(pg_temp.friday(public.feed(null, 20, 'people'))), 'Alice, Bob, Unknown Player 1',
          'his friends by name, everyone else unknown');
select is(pg_temp.friday(public.feed(null, 20, 'people')) -> 'players' -> 2 ->> 'log', null, 'an unknown player''s caption stays hidden');
select is(pg_temp.friday(public.feed(null, 20, 'people')) -> 'players' -> 1 ->> 'log', 'Card dead', 'a friend''s caption shows');
select is(pg_temp.friday(public.feed(null, 20, 'people')) ->> 'sessionId', null, 'only members can open the session');

-- Members: one post in every view, everyone named.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from jsonb_array_elements(public.feed(null, 20, 'people')) f where f ->> 'key' like '%20000000-0000-0000-0000-000000000001%'),
          1, 'a player sees the session once in Friends');
select is(pg_temp.names(pg_temp.friday(public.feed())), 'Alice, Bob, Carol', 'members see everyone');

-- The same post is on every player's profile.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select ok(pg_temp.friday(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000b')) is not null, 'it''s on Bob''s profile');
select ok(pg_temp.friday(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a')) is not null, 'and on Alice''s');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is(pg_temp.names(pg_temp.friday(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000c'))), 'Unknown Player 1, Unknown Player 2, Carol',
          'on a public profile, a stranger sees that person by name');

-- Likes and comments go on that one post, from anyone who can see it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is(public.toggle_post_like('group:20000000-0000-0000-0000-000000000001:') ->> 'liked', 'true', 'a friend of a player likes it');

-- Personal logs keep their own post.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select f ->> 'kind' from jsonb_array_elements(public.feed(null, 20, 'people')) f where f ->> 'key' like '%20000000-0000-0000-0000-000000000002%'),
          'person', 'a friend''s personal log is still their post');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is(public.toggle_post_like('group:20000000-0000-0000-0000-000000000001:') ->> 'liked', 'true', 'so does anyone who can see it on a public profile');
reset role;
update public.profiles set visibility = 'private' where id = '00000000-0000-0000-0000-00000000000c';
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select throws_ok($$ select public.toggle_post_like('group:20000000-0000-0000-0000-000000000001:') $$, 'P0001', 'not_allowed', 'strangers can''t like what they can''t see');

select * from finish();
rollback;
