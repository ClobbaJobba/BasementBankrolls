-- Feed posts link to their group. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(3);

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

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select is((select f ->> 'groupId' from jsonb_array_elements(public.feed()) f), '10000000-0000-0000-0000-000000000001', 'members get the group''s id on its posts');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select f ->> 'groupId' from jsonb_array_elements(public.feed(p_view => 'people')) f
            where f ->> 'key' = 'person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a'),
          '10000000-0000-0000-0000-000000000001', 'and on person posts from that group');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select f ->> 'groupId' from jsonb_array_elements(public.feed(p_view => 'people')) f
            where f ->> 'key' = 'person:20000000-0000-0000-0000-000000000001:00000000-0000-0000-0000-00000000000a'),
          null, 'people outside the group do not');

select * from finish();
rollback;
