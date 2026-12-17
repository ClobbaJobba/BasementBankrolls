-- Post titles, likes and comments. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(26);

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

-- Titles
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.set_my_post_title('20000000-0000-0000-0000-000000000001', '  My friends are home  ') $$, 'a player names their post');
select throws_ok($$ select public.set_my_post_title('20000000-0000-0000-0000-000000000001', repeat('x', 81)) $$, 'P0001', 'text_too_long', 'titles are 80 characters at most');
select is((select f -> 'players' -> 0 ->> 'title' from jsonb_array_elements(public.feed(p_view => 'people')) f
            where f ->> 'key' = 'person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a'),
          'My friends are home', 'the title is trimmed and on the post');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select throws_ok($$ select public.set_my_post_title('20000000-0000-0000-0000-000000000001', 'x') $$, 'P0001', 'not_allowed', 'only players name their posts');

-- Tags: on Alice's own post, named players carry their profile; unknown ones don't.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select f -> 'others' -> 0 ->> 'username' from jsonb_array_elements(public.feed(p_view => 'people')) f
            where f ->> 'key' = 'person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a'),
          'bob', 'group members see everyone else at the table tagged');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select f -> 'others' -> 0 ->> 'userId' from jsonb_array_elements(public.feed(p_view => 'people')) f
            where f ->> 'key' = 'person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a'),
          null, 'people you cannot name stay untagged');

-- Likes: Bob likes the group post; Dave (Alice's friend) likes Alice's own post.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is(public.toggle_post_like('group:20000000-0000-0000-0000-000000000001:'), '{"liked": true, "likes": 1}'::jsonb, 'a member likes the group post');
select is((select (f ->> 'likes')::int from jsonb_array_elements(public.feed()) f), 1, 'the feed counts it');
select is((select (f ->> 'liked')::boolean from jsonb_array_elements(public.feed()) f), true, 'and knows you liked it');
select is(public.toggle_post_like('group:20000000-0000-0000-0000-000000000001:'), '{"liked": false, "likes": 0}'::jsonb, 'liking again takes it back');
select public.toggle_post_like('group:20000000-0000-0000-0000-000000000001:');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is(public.toggle_post_like('person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a'),
          '{"liked": true, "likes": 1}'::jsonb, 'a friend likes a person post');
select throws_ok($$ select public.toggle_post_like('group:20000000-0000-0000-0000-000000000001:') $$, 'P0001', 'not_allowed', 'non-members cannot like the group post');
select throws_ok($$ select public.toggle_post_like('person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000b') $$, 'P0001', 'not_allowed', 'or a stranger''s post they cannot see');
select throws_ok($$ select public.toggle_post_like('person:20000000-0000-0000-0000-000000000002:00000000-0000-0000-0000-00000000000a') $$, 'P0001', 'not_allowed', 'live sessions are not posts yet');
select throws_ok($$ select public.toggle_post_like('nonsense') $$, 'P0001', 'not_allowed', 'made-up keys are refused');
select is((select count(*)::int from public.post_likes), 0, 'the tables cannot be read directly');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select throws_ok($$ select public.post_comments('person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a') $$, 'P0001', 'not_allowed', 'strangers cannot read comments');

-- Comments
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is(public.add_post_comment('person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a', '  nice run  ') ->> 'body', 'nice run', 'a friend comments');
select throws_ok($$ select public.add_post_comment('person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a', '   ') $$, 'P0001', 'empty_comment', 'blank comments are refused');
select is((public.post_comments('person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a') -> 0 ->> 'canDelete')::boolean, true, 'you can delete your own comment');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select (f ->> 'comments')::int from jsonb_array_elements(public.feed(p_view => 'people')) f
            where f ->> 'key' = 'person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a'), 1, 'the feed counts comments');
select is(public.add_post_comment('group:20000000-0000-0000-0000-000000000001:', 'gg all') ->> 'name', 'Alice', 'comments carry the author');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is(public.add_post_comment('group:20000000-0000-0000-0000-000000000001:', 'rematch?') ->> 'canDelete', 'true', 'Bob can delete his own');
reset role;
create temp table ids as select id, body from public.post_comments;
grant select on ids to authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok(format('select public.delete_post_comment(%L)', (select id from ids where body = 'gg all')),
  'P0001', 'not_allowed', 'but not someone else''s');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok(format('select public.delete_post_comment(%L)', (select id from ids where body = 'rematch?')),
  'the group owner removes a comment on the group post');

-- Blocks hide comments both ways.
reset role;
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000d');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(jsonb_array_length(public.post_comments('person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a')), 0, 'blocked people''s comments are hidden');

select * from finish();
rollback;
