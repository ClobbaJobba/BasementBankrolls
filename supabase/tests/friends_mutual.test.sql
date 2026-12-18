-- Friends are people who follow each other; the Players tab's my_people and suggested_people.
begin;
create extension if not exists pgtap with schema extensions;

select plan(16);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'd@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'e@test.local');
insert into public.profiles (id, username, display_name, visibility) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice', 'public'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob', 'public'),
  ('00000000-0000-0000-0000-00000000000c', 'cara', 'Cara', 'private'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave', 'public'),
  ('00000000-0000-0000-0000-00000000000e', 'ed', 'Ed', 'public');
insert into public.groups (id, name, owner_id, invite_token, currency) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1', 'USD');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000e', 'member');
insert into public.blocks (blocker_id, blocked_id) values
  ('00000000-0000-0000-0000-00000000000e', '00000000-0000-0000-0000-00000000000a');
-- One finished session with Alice and Dave.
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-01 20:00Z', '2026-12-02 01:00Z');
insert into public.session_players (session_id, user_id, display_name, is_live) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alice', false),
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', 'Dave', false);

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.friends(a text, b text) returns boolean language sql security definer as $$
  select private.are_friends(a::uuid, b::uuid);
$$;

-- Following back makes friends; either side unfollowing ends it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(public.follow_user('00000000-0000-0000-0000-00000000000b'), 'active', 'Alice follows Bob');
select ok(not pg_temp.friends('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'), 'one way is not friends');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.follow_user('00000000-0000-0000-0000-00000000000a');
select ok(pg_temp.friends('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'), 'following back makes them friends');
select ok((public.profile_view('00000000-0000-0000-0000-00000000000a') ->> 'isFriend')::boolean, 'the profile says friends');
select ok(public.profile_view('00000000-0000-0000-0000-00000000000a') -> 'friendRequest' = 'null'::jsonb, 'there are no friend requests any more');
select lives_ok($$ select public.remove_follower('00000000-0000-0000-0000-00000000000a') $$, 'Bob removes Alice as a follower');
select ok(not pg_temp.friends('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b'), 'that ends the friendship');

-- A pending request is not a friendship until it's approved.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.follow_user('00000000-0000-0000-0000-00000000000c');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.follow_user('00000000-0000-0000-0000-00000000000a');
select ok(not pg_temp.friends('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c'), 'Cara hasn''t approved Alice yet');
select public.respond_follow_request('00000000-0000-0000-0000-00000000000a', true);
select ok(pg_temp.friends('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c'), 'approving makes them friends');

-- my_people: everyone either way, with both directions.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(
  (select array_agg(username || ':' || coalesce(i_follow, '-') || ':' || coalesce(follows_me, '-') order by username) from public.my_people()),
  array['bob:-:active', 'cara:active:active'],
  'Bob still follows Alice (she was removed as his follower), and she is friends with Cara');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select array_agg(username) from public.my_people()), array['alice'], 'Bob sees Alice as a follower');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select count(*)::int from public.my_people()), 0, 'Dave has nobody yet');

-- suggested_people: your groups, not followed yet, most games together first, no blocks.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is(
  (select array_agg(username || ':' || sessions_together order by sessions_together desc, username) from public.suggested_people()),
  array['alice:1', 'bob:0', 'ed:0'],
  'Dave is shown Alice (one game together) first');
select is((select group_name from public.suggested_people() limit 1), 'Friday', 'with the group they share');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select array_agg(username order by username) from public.suggested_people()), array['bob', 'dave'], 'Alice isn''t shown Cara (she follows her) or Ed (blocked)');
select is((select count(*)::int from public.suggested_people(1)), 1, 'a limit caps the list');

select * from finish();
rollback;
