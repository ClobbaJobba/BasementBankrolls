-- People you may know, find_people, hide_suggestion and set_suggest_me. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(11);

-- Alice is friends with Bob and Eve. Bob's friends: Cara, Dan, Gina, Hal. Eve's friends: Dan.
-- Fay plays in Alice's group. Gina turned off being suggested. Alice blocked Hal.
insert into auth.users (id, email)
select ('00000000-0000-0000-0000-00000000000' || c)::uuid, c || '@test.local' from unnest(array['a','b','c','d','e','f','9','8']) c;
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'cara', 'Cara'),
  ('00000000-0000-0000-0000-00000000000d', 'dan', 'Dan'),
  ('00000000-0000-0000-0000-00000000000e', 'eve', 'Eve Stone'),
  ('00000000-0000-0000-0000-00000000000f', 'fay', 'Fay'),
  ('00000000-0000-0000-0000-000000000009', 'gina', 'Gina'),
  ('00000000-0000-0000-0000-000000000008', 'hal', 'Hal');
create function pg_temp.friends(p_a text, p_b text) returns void language sql as $$
  insert into public.follows (follower_id, followee_id, status) values
    (('00000000-0000-0000-0000-00000000000' || p_a)::uuid, ('00000000-0000-0000-0000-00000000000' || p_b)::uuid, 'active'),
    (('00000000-0000-0000-0000-00000000000' || p_b)::uuid, ('00000000-0000-0000-0000-00000000000' || p_a)::uuid, 'active');
$$;
select pg_temp.friends('a', 'b'), pg_temp.friends('a', 'e'), pg_temp.friends('b', 'c'), pg_temp.friends('b', 'd'),
       pg_temp.friends('b', '9'), pg_temp.friends('b', '8'), pg_temp.friends('e', 'd');
update public.profiles set suggest_me = false where username = 'gina';
insert into public.blocks (blocker_id, blocked_id) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000008');
insert into public.groups (id, name, owner_id, invite_token, currency) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1', 'USD');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000f', 'member');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');

select is((select array_agg(username order by ord) from public.people_you_may_know() with ordinality as t(user_id, username, display_name, avatar_url, mutual_count, mutual_names, group_name, sessions_together, ord)),
  array['dan', 'cara', 'fay'], 'friends of friends by friends in common, then group mates; not friends, hidden settings or blocked people');
select is((select mutual_names from public.people_you_may_know() where username = 'dan'), array['Bob', 'Eve Stone'], 'names up to two friends in common');
select is((select group_name from public.people_you_may_know() where username = 'fay'), 'Friday', 'says which group you share');

select public.hide_suggestion('person', '00000000-0000-0000-0000-00000000000c');
select is((select array_agg(username order by username) from public.people_you_may_know()), array['dan', 'fay'], 'a hidden person stays hidden');
select throws_ok($$ select public.hide_suggestion('nope', '00000000-0000-0000-0000-00000000000c') $$, '22023', null, 'only people and groups can be hidden');

select is((select follow_status || ':' || follows_you from public.find_people('bo')), 'active:true', 'search shows your follow status');
select is((select username from public.find_people('ston')), 'eve', 'search matches part of a display name');
select is((select count(*)::int from public.find_people('hal')), 0, 'blocked people never show up in search');
select is((select count(*)::int from public.find_people('gin')), 1, 'people who turned off suggestions can still be found');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select public.set_suggest_me(false);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select array_agg(username) from public.people_you_may_know()), array['dan'], 'turning off being suggested takes you out');

select set_config('role', 'anon', true);
select throws_ok($$ select * from public.people_you_may_know() $$, '42501', null, 'signed-out users cannot call it');

select * from finish();
rollback;
