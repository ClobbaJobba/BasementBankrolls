-- The layout overhaul: feed filters, the 'all' view, seen posts, my_results, avatars and
-- graphs for one game type. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(18);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob');
insert into public.groups (id, name, owner_id, invite_token, currency, is_personal) values
  ('10000000-0000-0000-0000-000000000001', 'Personal', '00000000-0000-0000-0000-00000000000a', 't1', 'USD', true),
  ('10000000-0000-0000-0000-000000000002', 'Basement', '00000000-0000-0000-0000-00000000000a', 't2', 'USD', false);
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'member');

-- P: a personal poker log named "Bellagio", with a note about a river card.
-- G: a group poker game in Basement, 4 hours long.
-- F: a flip in Basement.
insert into public.sessions (id, group_id, owner_id, status, game_kind, name, started_at, ended_at, created_at) values
  ('20000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a',
   'ended', 'poker_cash', 'Bellagio 1/2', '2026-12-01 12:00Z', '2026-12-01 12:00Z', '2026-12-01 13:00Z'),
  ('20000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a',
   'ended', 'poker_cash', 'Friday game', '2026-12-05 20:00Z', '2026-12-06 00:00Z', '2026-12-05 20:00Z'),
  ('20000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a',
   'ended', 'flips', null, '2026-12-07 12:00Z', '2026-12-07 12:00Z', '2026-12-07 12:00Z');
insert into public.session_players (id, session_id, user_id, display_name, is_live, log) values
  ('30000000-0000-0000-0000-00000000000a', '20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'Alice', false, 'Hit the river twice'),
  ('30000000-0000-0000-0000-00000000000b', '20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000a', 'Alice', false, null),
  ('30000000-0000-0000-0000-0000000000b2', '20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Bob', false, null),
  ('30000000-0000-0000-0000-00000000000c', '20000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000a', 'Alice', false, null),
  ('30000000-0000-0000-0000-0000000000c2', '20000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000b', 'Bob', false, null);
insert into public.buy_ins (session_id, player_id, amount_cents) values
  ('20000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 20000),
  ('20000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', 10000),
  ('20000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', 5000);
insert into public.flip_logs (session_id, price_cents, winner_id) values
  ('20000000-0000-0000-0000-00000000000c', 2000, '30000000-0000-0000-0000-0000000000c2');
insert into public.session_results (session_id, player_id, game_kind, result_cents) values
  ('20000000-0000-0000-0000-00000000000a', '30000000-0000-0000-0000-00000000000a', 'poker_cash', 15000),
  ('20000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-00000000000b', 'poker_cash', -5000),
  ('20000000-0000-0000-0000-00000000000b', '30000000-0000-0000-0000-0000000000b2', 'poker_cash', 5000),
  ('20000000-0000-0000-0000-00000000000c', '30000000-0000-0000-0000-00000000000c', 'flips', -2000),
  ('20000000-0000-0000-0000-00000000000c', '30000000-0000-0000-0000-0000000000c2', 'flips', 2000);

select set_config('role', 'authenticated', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}', true);

-- Logs filters (Alice's own posts).
select is(jsonb_array_length(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a')), 3, 'no filters: all 3 logs');
select is(jsonb_array_length(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a', '{"gameKinds":["flips"]}')), 1,
  'game type filter');
select is(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a', '{"personal":true}') -> 0 ->> 'name', 'Bellagio 1/2',
  'personal logs only');
select is(jsonb_array_length(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a',
  '{"groupIds":["10000000-0000-0000-0000-000000000002"]}')), 2, 'one group only');
select is(jsonb_array_length(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a',
  '{"personal":true,"groupIds":["10000000-0000-0000-0000-000000000002"]}')), 3, 'personal and a group together');
select is(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a', '{"query":"RIVER"}') -> 0 ->> 'name', 'Bellagio 1/2',
  'key words match the note, ignoring case');
select is(jsonb_array_length(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a', '{"query":"friday"}')), 1,
  'key words match the name');
select is(jsonb_array_length(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a', '{"query":"100%"}')), 0,
  'a % in the search is plain text');
select is(jsonb_array_length(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a',
  '{"from":"2026-12-04T00:00:00Z","to":"2026-12-06T00:00:00Z"}')), 1, 'between two dates (by start)');

-- The 'all' view: group sessions show once, as the group's post.
select is(jsonb_array_length(public.feed(null, 20, 'all')), jsonb_array_length(public.feed(null, 20, 'sessions')),
  'all: your own sessions are not repeated as person posts');

-- Seen posts.
select is((public.feed(null, 20, 'sessions') -> 0 ->> 'seen')::boolean, false, 'a new post is unseen');
select public.mark_feed_seen(array[public.feed(null, 20, 'sessions') -> 0 ->> 'key']);
select is((public.feed(null, 20, 'sessions') -> 0 ->> 'seen')::boolean, true, 'after scrolling past it, it is seen');
select throws_ok($$ select public.mark_feed_seen(array_fill('x'::text, array[201])) $$, 'too_many_posts');

-- my_results with stakes.
select is((select sum(stake_cents)::bigint from public.my_results()), 37000::bigint, 'stakes: 200 + 150 buy-ins + 20 flip');
select is((select count(*)::int from public.my_results('2026-12-05', '2026-12-08')), 2, 'my_results by time frame');

-- Graph for one game type.
select is((select count(*)::int from public.bankroll_series('{}', null, null, 'flips')), 1, 'graph rows for flips only');

-- Avatars: only a file in your own folder that exists.
select throws_ok($$ select public.set_avatar('00000000-0000-0000-0000-00000000000b/x.jpg') $$, 'invalid_photo');
reset role;
insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-00000000000a/me.jpg');
select set_config('role', 'authenticated', true);
select public.set_avatar('00000000-0000-0000-0000-00000000000a/me.jpg');
select is((select avatar_url from public.profiles where id = '00000000-0000-0000-0000-00000000000a'),
  '00000000-0000-0000-0000-00000000000a/me.jpg', 'your picture is set');

select * from finish();
rollback;
