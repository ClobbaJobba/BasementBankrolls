-- Friends and follows. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(28);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'd@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave_b', 'Dave');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.friends(a text, b text) returns boolean language sql security definer as $$
  select private.are_friends(a::uuid, b::uuid);
$$;

-- Friends are people who follow each other (..._friends_are_mutual_follows.sql). The old
-- friend RPCs still work, on follows.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(public.send_friend_request('00000000-0000-0000-0000-00000000000b'), 'requested', 'Alice "asks" Bob: a follow request to his private profile');
select is(public.send_friend_request('00000000-0000-0000-0000-00000000000b'), 'requested', 'asking twice is fine');
select throws_ok($$ select public.send_friend_request('00000000-0000-0000-0000-00000000000a') $$, 'P0001', 'invalid_user', 'you cannot friend yourself');
select ok(not pg_temp.friends('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'), 'not friends until Bob accepts');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.follows), 0, 'others cannot see the request');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select status from public.follows where follower_id = '00000000-0000-0000-0000-00000000000a'), 'pending', 'Bob sees the follow request');
select lives_ok($$ select public.respond_friend_request('00000000-0000-0000-0000-00000000000a', true) $$, 'Bob accepts (and follows back)');
select is((select count(*)::int from public.follows where status = 'active'), 1, 'Bob''s own follow back waits for Alice (her profile is private too)');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.respond_follow_request('00000000-0000-0000-0000-00000000000b', true) $$, 'Alice approves Bob');
select ok(pg_temp.friends('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'), 'now they are friends');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.respond_friend_request('00000000-0000-0000-0000-00000000000a', true) $$, 'P0001', 'no_request', 'the request is gone');

-- Following someone who follows you makes you friends; unfollowing ends it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.set_profile_visibility('public');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.set_profile_visibility('public');
select public.follow_user('00000000-0000-0000-0000-00000000000b');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is(public.send_friend_request('00000000-0000-0000-0000-00000000000c'), 'friends', 'following back makes a friendship');
select lives_ok($$ select public.remove_friend('00000000-0000-0000-0000-00000000000c') $$, 'you can unfriend');
select ok(not pg_temp.friends('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c'), 'unfriended');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.unfollow_user('00000000-0000-0000-0000-00000000000b');
select public.set_profile_visibility('private');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.set_profile_visibility('private');

-- Follows: private profiles need approval.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is(public.follow_user('00000000-0000-0000-0000-00000000000a'), 'pending', 'following a private profile is a request');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.respond_follow_request('00000000-0000-0000-0000-00000000000c', true) $$, 'Alice approves Carol');
select is((select status from public.follows where follower_id = '00000000-0000-0000-0000-00000000000c'), 'active', 'Carol follows Alice');
select lives_ok($$ select public.remove_follower('00000000-0000-0000-0000-00000000000c') $$, 'Alice can remove a follower');
select is((select count(*)::int from public.follows where follower_id = '00000000-0000-0000-0000-00000000000c'), 0, 'Carol no longer follows Alice');

-- Public profiles: instant follows, and going public approves waiting requests.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select public.follow_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.set_profile_visibility('public') $$, 'Alice goes public');
select is((select status from public.follows where follower_id = '00000000-0000-0000-0000-00000000000d'), 'active', 'Dave''s waiting request is approved');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is(public.follow_user('00000000-0000-0000-0000-00000000000a'), 'active', 'following a public profile is instant');
select lives_ok($$ select public.unfollow_user('00000000-0000-0000-0000-00000000000a') $$, 'you can unfollow');

-- Search.
select is((select array_agg(username order by username) from public.search_users('@B')), array['bob'], 'search matches the start of usernames, any case, ignoring @');
select is((select count(*)::int from public.search_users('d_')), 0, 'underscores are matched literally');
select is((select count(*)::int from public.search_users('%')), 0, 'wildcards are ignored');

-- Blocking ends friendships and follows, and hides people from search.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.block_user('00000000-0000-0000-0000-00000000000a');
select ok(not pg_temp.friends('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'), 'blocking ends the friendship');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.follow_user('00000000-0000-0000-0000-00000000000b') $$, 'P0001', 'invalid_user', 'a blocked person cannot follow you');

select * from finish();
rollback;
