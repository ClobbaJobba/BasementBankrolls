-- Bios and the profile's all-time stats rows. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(13);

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
-- Bios: set, shown on the profile header (even a private one), cleared by blank.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(public.set_bio('  Friday regular.  '), 'Friday regular.', 'set_bio trims and saves');
select is((select bio from public.profiles where id = '00000000-0000-0000-0000-00000000000a'), 'Friday regular.', 'the bio is on the profile');
select throws_ok($$ select public.set_bio(repeat('x', 161)) $$, 'P0001', 'invalid_bio', 'over 160 characters is refused');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is(public.profile_view('00000000-0000-0000-0000-00000000000a') ->> 'bio', 'Friday regular.', 'strangers see the bio on a private profile');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is(public.set_bio('   '), null, 'blank clears the bio');
select is(public.profile_view('00000000-0000-0000-0000-00000000000a') ->> 'bio', null, 'and it is gone from the profile');

-- profile_results follows the profile rules.
select is((select count(*)::int from public.profile_results('00000000-0000-0000-0000-00000000000a')), 2, 'you see all your own results');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select is((select sum(stake_cents)::int from public.profile_results('00000000-0000-0000-0000-00000000000a')), 2500, 'friends see results with stakes');
select is((select sum(rebuys)::int from public.profile_results('00000000-0000-0000-0000-00000000000a')), 0, 'and rebuys (one buy-in each, so none)');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is((select count(*)::int from public.profile_results('00000000-0000-0000-0000-00000000000a')), 0, 'strangers see nothing on a private profile');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.set_profile_visibility('public');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is((select sum(result_cents)::int from public.profile_results('00000000-0000-0000-0000-00000000000a')), 500, 'anyone sees a public profile''s results');

-- Signed-out callers can't use either.
select ok(not has_function_privilege('anon', 'public.set_bio(text)', 'execute'), 'anon cannot set a bio');
select ok(not has_function_privilege('anon', 'public.profile_results(uuid)', 'execute'), 'anon cannot read profile results');

select * from finish();
rollback;
