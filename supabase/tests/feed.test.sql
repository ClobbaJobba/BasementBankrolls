-- The feed, group follows and session photos. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(29);

-- Alice and Bob are in Friday. Dave is Alice's friend (not in Friday). Erin follows Alice
-- (private, approved). Frank is a stranger.
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || c)::uuid, c || '@test.local' from unnest(array['a','b','d','e','f']) c;
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave'),
  ('00000000-0000-0000-0000-00000000000e', 'erin', 'Erin'),
  ('00000000-0000-0000-0000-00000000000f', 'frank', 'Frank');
insert into public.friendships (user_a, user_b) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000d');
insert into public.follows (follower_id, followee_id, status) values ('00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000a', 'active');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member');
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-01 20:00Z', '2026-12-02 01:00Z'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'live', '2026-12-12 20:00Z', null);
insert into public.session_players (id, session_id, user_id, display_name, is_live, cash_out_cents, log, created_at) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alice', false, 3000, 'Ran hot', '2026-12-01 20:00Z'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Bob', false, 1000, 'Card dead', '2026-12-01 20:01Z'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Alice', true, null, null, '2026-12-12 20:00Z');
insert into public.session_results (session_id, player_id, game_kind, result_cents) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', 1000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'poker_cash', -1000);

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select is((select count(*)::int from public.group_follows), 2, 'members follow their group automatically');

-- Photos: Alice uploads two, a third is refused; Frank can't upload into her folder.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('session-photos', '20000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-00000000000a/1.jpg') $$, 'a player uploads a photo');
select lives_ok($$ select public.add_session_photo('20000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-00000000000a/1.jpg') $$, 'and records it');
insert into storage.objects (bucket_id, name) values ('session-photos', '20000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-00000000000a/2.jpg');
select public.add_session_photo('20000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-00000000000a/2.jpg');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('session-photos', '20000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-00000000000a/3.jpg') $$,
  '42501', null, 'a third photo is refused');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('session-photos', '20000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-00000000000b/x.jpg') $$,
  '42501', null, 'you cannot upload into someone else''s folder');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('session-photos', '20000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-00000000000f/x.jpg') $$,
  '42501', null, 'you cannot upload to a session you did not play');
select is((select count(*)::int from storage.objects where bucket_id = 'session-photos'), 0, 'strangers cannot see the photos');

-- Bob (member): one group post with everyone, logs and photos. The live session isn't posted.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is(jsonb_array_length(public.feed()), 1, 'members get one post per ended session');
select is(public.feed() -> 0 ->> 'kind', 'group', 'it is a group post');
select is(jsonb_array_length(public.feed() -> 0 -> 'players'), 2, 'with every player');
select is(public.feed() -> 0 -> 'players' -> 1 ->> 'log', 'Card dead', 'and each player''s log');
select is(jsonb_array_length(public.feed() -> 0 -> 'players' -> 0 -> 'photos'), 2, 'and their photos');
select is((select count(*)::int from storage.objects where bucket_id = 'session-photos'), 2, 'members can see the photos');

-- The people view: Bob sees his own post (not Alice's: they're not friends).
select is(jsonb_array_length(public.feed(null, 20, 'people')), 1, 'the people view shows your own post');
select is(public.feed(null, 20, 'people') -> 0 -> 'players' -> 0 ->> 'name', 'Bob', 'about you');
select isnt(public.feed(null, 20, 'people') -> 0 ->> 'sessionId', null, 'members can open the session from a person post');
select throws_ok($$ select public.feed(null, 20, 'nope') $$, 'P0001', 'invalid_view', 'unknown views are refused');

-- Dave (Alice's friend, not a member): no session summary, but a person post about Alice only.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is(jsonb_array_length(public.feed()), 0, 'non-members get no session summary');
select is(public.feed(null, 20, 'people') -> 0 ->> 'kind', 'person', 'friends get a person post');
select is(jsonb_array_length(public.feed(null, 20, 'people') -> 0 -> 'players'), 1, 'about just that person');
select is(public.feed(null, 20, 'people') -> 0 ->> 'groupName', null, 'without the private group''s name');
select is(public.feed(null, 20, 'people') -> 0 -> 'players' -> 0 -> 'details' -> 'poker_cash' ->> 'cashOutCents', '3000', 'with her cash-out');
select is(jsonb_array_length(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000b')), 0, 'filtering to someone you cannot see returns nothing');

-- Erin (approved follower) sees it; once Alice hides the session, she doesn't.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is(jsonb_array_length(public.feed(null, 20, 'people')), 1, 'followers get the person post');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(jsonb_array_length(public.feed(null, 20, 'people', '00000000-0000-0000-0000-00000000000a')), 1, 'your own posts, for the Account tab');
select public.set_hidden_from_profile('20000000-0000-0000-0000-000000000001', true);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is(jsonb_array_length(public.feed(null, 20, 'people')), 0, 'hidden sessions drop out of followers'' feeds');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is(jsonb_array_length(public.feed(null, 20, 'people')), 1, 'but friends still see them');

-- Leaving a group unfollows it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.leave_group('10000000-0000-0000-0000-000000000001');
select is((select count(*)::int from public.group_follows where user_id = '00000000-0000-0000-0000-00000000000b'), 0, 'leaving unfollows');
select is(jsonb_array_length(public.feed()), 0, 'and the group''s posts leave your feed');

select * from finish();
rollback;
