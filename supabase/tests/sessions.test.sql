-- Task 7: live sessions. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(27);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'd@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1'),
  ('10000000-0000-0000-0000-000000000002', 'Sunday', '00000000-0000-0000-0000-00000000000a', 't2');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b', 'member');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.player(p_session uuid, p_user text) returns uuid language sql as $$
  select id from public.session_players where session_id = p_session and user_id = p_user::uuid;
$$;

-- Bob (a member) starts a session; he's its owner and first player.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
create temp table s1 as select * from public.start_session('10000000-0000-0000-0000-000000000001');
grant select on s1 to authenticated;
select is((select owner_id from s1), '00000000-0000-0000-0000-00000000000b'::uuid, 'the starter owns the session');
select is((select status from s1), 'live', 'new sessions are live');
select is((select game_kind from s1), 'poker_cash', 'sessions are poker by default');
select isnt(pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000b'), null, 'the starter is the first player');

-- Starting a second session while live in one is blocked.
select throws_ok($$ select public.start_session('10000000-0000-0000-0000-000000000002') $$,
  'P0001', 'already_in_live_session', 'you cannot start a session while live in another');
-- Side games can't be a session's main game; unknown games are rejected.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.start_session('10000000-0000-0000-0000-000000000001', 'flips') $$,
  'P0001', 'unknown_game', 'flips is a side game, not a main game');
select throws_ok($$ select public.start_session('10000000-0000-0000-0000-000000000001', 'blackjack') $$,
  'P0001', 'unknown_game', 'unknown game types are rejected');

-- Non-members can't start or join.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ select public.start_session('10000000-0000-0000-0000-000000000001') $$, 'P0001', 'not_allowed', 'non-members cannot start sessions');
select throws_ok($$ select public.join_session((select id from s1)) $$, 'P0001', 'not_allowed', 'non-members cannot join');

-- Carol and Alice join.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select lives_ok($$ select public.join_session((select id from s1)) $$, 'a member can join a live session');
select lives_ok($$ select public.join_session((select id from s1)) $$, 'joining twice is fine');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.join_session((select id from s1)) $$, 'the group owner joins too');

-- Admin-only groups: a plain member can't start.
reset role;
update public.groups set session_starters = 'admins' where id = '10000000-0000-0000-0000-000000000002';
insert into public.group_members (group_id, user_id, role) values ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000c', 'member');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.start_session('10000000-0000-0000-0000-000000000002') $$, 'P0001', 'not_allowed',
  'when only admins may start, a member cannot');

-- Buy-ins: your own, or the session owner's for anyone. Two at once both count.
select lives_ok($$ select public.add_buy_in(pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000c'), 2000) $$, 'you can add your own buy-in');
select throws_ok($$ select public.add_buy_in(pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000a'), 2000) $$,
  'P0001', 'not_allowed', 'you cannot add a buy-in for someone else');
select throws_ok($$ select public.add_buy_in(pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000c'), 0) $$,
  'P0001', 'invalid_amount', 'a $0 buy-in is rejected');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.add_buy_in(pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000c'), 1500) $$, 'the session owner can add a buy-in for anyone');
reset role;
select is((select sum(amount_cents)::int from public.buy_ins where player_id = pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000c')),
  3500, 'both buy-ins are kept');

-- Removing a buy-in.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select lives_ok($$ select public.remove_buy_in((select id from public.buy_ins where amount_cents = 1500)) $$, 'you can remove your own buy-in');

-- Flips.
select lives_ok($$ select public.record_flip((select id from s1),
  pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000c'),
  pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000a'), 1000,
  pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000c')) $$, 'a player can record their own flip');
select throws_ok($$ select public.record_flip((select id from s1),
  pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000a'),
  pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000b'), 1000,
  pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000a')) $$, 'P0001', 'not_allowed',
  'you cannot record a flip between two other players');
select throws_ok($$ select public.record_flip((select id from s1),
  pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000c'),
  pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000a'), 1000,
  pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000b')) $$, 'P0001', 'invalid_flip',
  'the winner must be one of the two flip players');

-- Cashing out: your chip stack; you're no longer live, so you could join another game.
select lives_ok($$ select public.set_cash_out(pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000c'), 5000) $$, 'you can submit your chip stack');
reset role;
select is((select is_live from public.session_players where id = pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000c')),
  false, 'cashing out ends your live status');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.set_cash_out(pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000c'), -1) $$,
  'P0001', 'invalid_amount', 'a negative chip stack is rejected');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.set_cash_out(pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000a'), 0) $$,
  'the session owner can submit a chip stack for anyone');

-- my_live_session tells the app where you're playing.
select is((select session_id from public.my_live_session()), (select id from s1), 'my_live_session finds your live session');

select * from finish();
rollback;
