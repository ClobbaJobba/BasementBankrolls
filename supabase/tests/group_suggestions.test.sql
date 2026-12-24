-- suggested_groups and group_ties. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(9);

-- Alice is friends with Bob and Eve. Xan is a friend of Bob's (not Alice's). Owen owns groups.
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || c)::uuid, c || '@test.local' from unnest(array['a','b','e','f','9']) c;
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000e', 'eve', 'Eve'),
  ('00000000-0000-0000-0000-00000000000f', 'xan', 'Xan'),
  ('00000000-0000-0000-0000-000000000009', 'owen', 'Owen');
create function pg_temp.friends(p_a text, p_b text) returns void language sql as $$
  insert into public.follows (follower_id, followee_id, status) values
    (('00000000-0000-0000-0000-00000000000' || p_a)::uuid, ('00000000-0000-0000-0000-00000000000' || p_b)::uuid, 'active'),
    (('00000000-0000-0000-0000-00000000000' || p_b)::uuid, ('00000000-0000-0000-0000-00000000000' || p_a)::uuid, 'active');
$$;
select pg_temp.friends('a', 'b'), pg_temp.friends('a', 'e'), pg_temp.friends('b', 'f');

-- 1 Chapter: public, Bob and Eve play.     2 Sunday: public, Eve follows.
-- 3 Late: public, Xan plays.                4 Quiet: private, Bob plays.
-- 5 Shy: public, Bob plays but hides it.   6 Mine: public, Alice plays.
-- 7 Banned: public, Bob plays, Alice is banned.
insert into public.groups (id, name, owner_id, invite_token, currency, visibility, public_since) values
  ('10000000-0000-0000-0000-000000000001', 'Chapter', '00000000-0000-0000-0000-000000000009', 'G1', 'USD', 'public', '2026-01-01'),
  ('10000000-0000-0000-0000-000000000002', 'Sunday', '00000000-0000-0000-0000-000000000009', 'G2', 'USD', 'public', '2026-01-01'),
  ('10000000-0000-0000-0000-000000000003', 'Late', '00000000-0000-0000-0000-000000000009', 'G3', 'USD', 'public', '2026-01-01'),
  ('10000000-0000-0000-0000-000000000004', 'Quiet', '00000000-0000-0000-0000-000000000009', 'G4', 'USD', 'private', null),
  ('10000000-0000-0000-0000-000000000005', 'Shy', '00000000-0000-0000-0000-000000000009', 'G5', 'USD', 'public', '2026-01-01'),
  ('10000000-0000-0000-0000-000000000006', 'Mine', '00000000-0000-0000-0000-000000000009', 'G6', 'USD', 'public', '2026-01-01'),
  ('10000000-0000-0000-0000-000000000007', 'Banned', '00000000-0000-0000-0000-000000000009', 'G7', 'USD', 'public', '2026-01-01');
insert into public.group_members (group_id, user_id, role)
select ('10000000-0000-0000-0000-00000000000' || g)::uuid, '00000000-0000-0000-0000-000000000009', 'owner' from generate_series(1, 7) g;
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000e', 'member'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000f', 'member'),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-00000000000a', 'member'),
  ('10000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-00000000000b', 'member');
insert into public.group_follows (group_id, user_id) values ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000e')
  on conflict do nothing;
insert into public.hidden_groups (user_id, group_id) values ('00000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-000000000005');
insert into public.group_bans (group_id, user_id) values ('10000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-00000000000a');

-- Chapter's latest night, with Bob's post title.
insert into public.sessions (id, group_id, owner_id, status, started_at, ended_at, name) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000009', 'ended', '2026-12-01 20:00Z', '2026-12-02 01:00Z', null);
insert into public.session_players (id, session_id, user_id, display_name, is_live, post_title) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Bob', false, 'Quad nines on the river');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');

select is((select array_agg(name order by ord) from public.suggested_groups() with ordinality as t(id, name, avatar_url, players, followers, friends_playing, playing_names, friends_following, following_names, friends_of_friends, via_name, latest_session_id, latest_title, latest_photo_path, ord)),
  array['Chapter', 'Sunday', 'Late'], 'friends play, then friends follow, then friends of friends; never private, hidden by the friend, your own or banned');
select is((select playing_names from public.suggested_groups() where name = 'Chapter'), array['Bob', 'Eve'], 'names the friends who play');
select is((select following_names from public.suggested_groups() where name = 'Sunday'), array['Eve'], 'names the friends who follow');
select is((select friends_of_friends || ' via ' || via_name from public.suggested_groups() where name = 'Late'), '1 via Bob', 'friends of friends, through which friend');
select is((select players || '/' || followers from public.suggested_groups() where name = 'Sunday'), '1/1', 'members are not counted as followers');
select is((select latest_title from public.suggested_groups() where name = 'Chapter'), 'Quad nines on the river', 'carries the latest public night');

select public.hide_suggestion('group', '10000000-0000-0000-0000-000000000002');
select is((select array_agg(name order by name) from public.suggested_groups()), array['Chapter', 'Late'], 'a hidden group stays hidden');

select is((select array_agg(group_id::text || ':' || is_member order by group_id) from public.group_ties(array[
    '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000006']::uuid[])),
  array['10000000-0000-0000-0000-000000000001:false', '10000000-0000-0000-0000-000000000006:true'], 'ties for public groups and your own, never a private one');

select set_config('role', 'anon', true);
select throws_ok($$ select * from public.suggested_groups() $$, '42501', null, 'signed-out users cannot call it');

select * from finish();
rollback;
