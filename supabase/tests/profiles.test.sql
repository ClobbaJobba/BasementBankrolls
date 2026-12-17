-- Who sees what on a profile. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(21);

-- Alice plays in Friday with Bob and Carol. Dave is Alice's friend (not in Friday) and
-- friends with Bob. Erin follows nobody. Frank will follow Alice.
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || c)::uuid, c || '@test.local' from unnest(array['a','b','c','d','e','f']) c;
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave'),
  ('00000000-0000-0000-0000-00000000000e', 'erin', 'Erin'),
  ('00000000-0000-0000-0000-00000000000f', 'frank', 'Frank');
insert into public.friendships (user_a, user_b) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000d'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000d');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member');
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-01 20:00Z', '2026-12-02 01:00Z'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'ended', '2026-12-05 20:00Z', '2026-12-06 01:00Z');
insert into public.session_players (id, session_id, user_id, display_name, is_live, cash_out_cents, created_at) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alice', false, 3000, '2026-12-01 20:00Z'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Bob', false, 1000, '2026-12-01 20:01Z'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'Carol', false, 2000, '2026-12-01 20:02Z'),
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Alice', false, 0, '2026-12-05 20:00Z');
insert into public.buy_ins (session_id, player_id, amount_cents) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 2000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 2000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003', 2000),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000004', 500);
insert into public.session_results (session_id, player_id, game_kind, result_cents) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', 1000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'poker_cash', -1000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003', 'poker_cash', 0),
  ('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000004', 'poker_cash', -500);

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.first_session() returns jsonb language sql as $$
  select public.profile_sessions('00000000-0000-0000-0000-00000000000a') -> -1;  -- oldest = the Dec 1 game
$$;

-- Nothing can be hidden any more.
select is(to_regprocedure('public.set_hidden_from_profile(uuid, boolean)'), null, 'there is no hide option');

-- Dave (friend, not in the group): everything, with non-friends redacted.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is(public.profile_view('00000000-0000-0000-0000-00000000000a') ->> 'access', 'full', 'friends get full access');
select is(jsonb_array_length(public.profile_sessions('00000000-0000-0000-0000-00000000000a')), 2, 'friends see every session');
select is((select sum(result_cents)::int from public.profile_totals('00000000-0000-0000-0000-00000000000a')), 500, 'friends see full totals');
select is(pg_temp.first_session() -> 'others' -> 0 ->> 'name', 'Bob', 'a mutual friend is shown by name');
select is(pg_temp.first_session() -> 'others' -> 1 ->> 'name', 'Unknown Player 1', 'non-friends are Unknown Player 1');
select is(pg_temp.first_session() ->> 'groupName', 'Friday', 'with the group''s name');
select is(pg_temp.first_session() -> 'details' -> 'poker_cash' ->> 'buyInCents', '2000', 'Alice''s buy-in is shown');
select is(pg_temp.first_session() -> 'details' -> 'poker_cash' ->> 'buyInCount', '1', 'with how many times she bought in, for the recap card');

-- Erin (stranger) and a private profile: nothing.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is(public.profile_view('00000000-0000-0000-0000-00000000000a') ->> 'access', 'none', 'strangers see a private profile''s name only');
select is(jsonb_array_length(public.profile_sessions('00000000-0000-0000-0000-00000000000a')), 0, 'and no sessions');
select is((select count(*)::int from public.profile_totals('00000000-0000-0000-0000-00000000000a')), 0, 'and no totals');

-- Frank follows; Alice approves. Followers see every session, with other players redacted.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select public.follow_user('00000000-0000-0000-0000-00000000000a');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.respond_follow_request('00000000-0000-0000-0000-00000000000f', true);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select is(public.profile_view('00000000-0000-0000-0000-00000000000a') ->> 'access', 'follower', 'approved followers get follower access');
select is(jsonb_array_length(public.profile_sessions('00000000-0000-0000-0000-00000000000a')), 2, 'followers see every session');
select is(pg_temp.first_session() -> 'others' -> 0 ->> 'name', 'Unknown Player 1', 'other players are unknown to followers');
select is(pg_temp.first_session() -> 'others' -> 0 -> 'details' -> 'poker_cash' ->> 'buyInCents', '2000', 'but their buy-ins show');
select is(pg_temp.first_session() -> 'details' -> 'poker_cash' ->> 'cashOutCents', '3000', 'followers see her chip stack');
select is((select sum(result_cents)::int from public.profile_totals('00000000-0000-0000-0000-00000000000a')), 500, 'follower totals include every session');

-- Bob (group member and friend of Dave, not Alice's friend): Alice is private, Bob doesn't follow.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is(public.profile_view('00000000-0000-0000-0000-00000000000a') ->> 'followersCount', '1', 'follower counts are public');

-- Going public: Erin now sees follower-level, no follow needed.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.set_profile_visibility('public');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is(public.profile_view('00000000-0000-0000-0000-00000000000a') ->> 'access', 'follower', 'anyone sees a public profile like a follower');
select is(jsonb_array_length(public.profile_sessions('00000000-0000-0000-0000-00000000000a')), 2, 'including its sessions');

select * from finish();
rollback;
