-- Flips are logged as one entry: a price, the players and a winner. The winner takes the pot.
begin;
create extension if not exists pgtap with schema extensions;

select plan(30);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'd@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'e@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dan', 'Dan'),
  ('00000000-0000-0000-0000-00000000000e', 'erin', 'Erin');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
-- Alice owns the group, Dan is an admin, Bob and Carol are members. Erin is not in it.
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', 'admin');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.results(p_session uuid) returns text[] language sql as $$
  select array_agg(sp.display_name || ':' || r.result_cents order by sp.display_name)
    from public.session_results r join public.session_players sp on sp.id = r.player_id
   where r.session_id = p_session and r.game_kind = 'flips';
$$;
create temp table ids (name text primary key, id uuid);
grant all on ids to authenticated;

-- Flips can't run as a live session any more, or have presets.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.start_session('10000000-0000-0000-0000-000000000001', 'flips') $$,
  'P0001', 'log_only', 'flips cannot be started as a live session');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.create_preset('10000000-0000-0000-0000-000000000001', 'Flip', 'flips', '{}'::jsonb) $$,
  'P0001', 'log_only', 'flips have no presets');

-- Bob logs a $20 flip between Alice, Bob, Carol and Dan. Carol wins.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select lives_ok($$
  insert into ids select 'flip', public.save_flip(null, '10000000-0000-0000-0000-000000000001', 2000,
    array['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b',
          '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000d']::uuid[],
    '00000000-0000-0000-0000-00000000000c', '2026-12-12 21:00+00', null)
$$, 'any member can log a flip');
reset role;
select is(pg_temp.results((select id from ids where name = 'flip')),
  array['Alice:-2000', 'Bob:-2000', 'Carol:6000', 'Dan:-2000'],
  'the winner takes the pot: +$60, everyone else -$20');
select results_eq(
  $$ select status, game_kind, name, started_at = ended_at, created_by from public.sessions where id = (select id from ids where name = 'flip') $$,
  $$ values ('ended'::text, 'flips'::text, 'Flip'::text, true, '00000000-0000-0000-0000-00000000000b'::uuid) $$,
  'a flip is saved as an ended flips session named "Flip", made by Bob');
select is((select count(*)::int from public.session_players where session_id = (select id from ids where name = 'flip') and not is_live),
  4, 'every player is in it, and nobody is live');

-- The results show up in your totals and on the group's leaderboard.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is((select sum(result_cents)::int from public.my_totals() where game_kind = 'flips'), 6000, 'Carol''s Bankroll counts the flip');
select is((select sum(result_cents)::int from public.group_leaderboard('10000000-0000-0000-0000-000000000001', null, null) where game_kind = 'flips'),
  0, 'the leaderboard has the flip, and it adds up to zero');
select is((select count(*)::int from public.flip_logs), 1, 'members can read the flip log');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select is((select count(*)::int from public.flip_logs), 0, 'people outside the group cannot read it');

-- Bad entries are refused.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.save_flip(null, '10000000-0000-0000-0000-000000000001', 0,
    array['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b']::uuid[],
    '00000000-0000-0000-0000-00000000000a', now(), null) $$,
  'P0001', 'invalid_amount', 'the price must be more than zero');
select throws_ok($$ select public.save_flip(null, '10000000-0000-0000-0000-000000000001', 1000,
    array['00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b']::uuid[],
    '00000000-0000-0000-0000-00000000000b', now(), null) $$,
  'P0001', 'need_two_players', 'a flip needs at least two different players');
select throws_ok($$ select public.save_flip(null, '10000000-0000-0000-0000-000000000001', 1000,
    array['00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000e']::uuid[],
    '00000000-0000-0000-0000-00000000000b', now(), null) $$,
  'P0001', 'not_in_group', 'every player must be in the group');
select throws_ok($$ select public.save_flip(null, '10000000-0000-0000-0000-000000000001', 1000,
    array['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b']::uuid[],
    '00000000-0000-0000-0000-00000000000c', now(), null) $$,
  'P0001', 'invalid_winner', 'the winner must be one of the players');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select throws_ok($$ select public.save_flip(null, '10000000-0000-0000-0000-000000000001', 1000,
    array['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b']::uuid[],
    '00000000-0000-0000-0000-00000000000a', now(), null) $$,
  'P0001', 'not_allowed', 'people outside the group cannot log flips there');

-- Editing: only whoever logged it, or the group owner or an admin.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.save_flip((select id from ids where name = 'flip'), null, 2000,
    array['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c']::uuid[],
    '00000000-0000-0000-0000-00000000000c', now(), null) $$,
  'P0001', 'not_allowed', 'a player who did not log it cannot edit it');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.set_my_log((select id from ids where name = 'flip'), 'Unlucky');
-- Bob fixes it: it was $10, Dan wasn't in it, and Alice won.
select lives_ok($$ select public.save_flip((select id from ids where name = 'flip'), null, 1000,
    array['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b',
          '00000000-0000-0000-0000-00000000000c']::uuid[],
    '00000000-0000-0000-0000-00000000000a', '2026-12-12 21:00+00', 'Last hand') $$,
  'whoever logged it can edit it');
reset role;
select is(pg_temp.results((select id from ids where name = 'flip')),
  array['Alice:2000', 'Bob:-1000', 'Carol:-1000'], 'the results are worked out again');
select is((select log from public.session_players where session_id = (select id from ids where name = 'flip') and user_id = '00000000-0000-0000-0000-00000000000b'),
  'Unlucky', 'players who stay in keep their notes');
select is((select name from public.sessions where id = (select id from ids where name = 'flip')), 'Last hand', 'the name can be changed');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select lives_ok($$ select public.save_flip((select id from ids where name = 'flip'), null, 1000,
    array['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b']::uuid[],
    '00000000-0000-0000-0000-00000000000b', '2026-12-12 21:00+00', null) $$,
  'a group admin can edit it');
reset role;
select is(pg_temp.results((select id from ids where name = 'flip')),
  array['Alice:-1000', 'Bob:1000'], 'heads-up: the winner gets the other player''s price');

-- Profiles and the feed show the price and how many were in it.
select is(private.profile_detail_flips((select id from public.session_players where session_id = (select id from ids where name = 'flip') and user_id = '00000000-0000-0000-0000-00000000000a')),
  '{"priceCents": 1000, "players": 2}'::jsonb, 'the flip detail has the price and player count');

-- A poker session can't be edited as a flip.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into ids select 'poker', id from public.start_session('10000000-0000-0000-0000-000000000001', 'poker_cash');
select throws_ok($$ select public.save_flip((select id from ids where name = 'poker'), null, 1000,
    array['00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b']::uuid[],
    '00000000-0000-0000-0000-00000000000a', now(), null) $$,
  'P0001', 'not_found', 'only flip logs can be edited as flips');

-- Deleting: the same people who can edit it (whoever logged it, the owner, admins).
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
insert into ids select 'flip2', public.save_flip(null, '10000000-0000-0000-0000-000000000001', 500,
  array['00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c']::uuid[],
  '00000000-0000-0000-0000-00000000000b', now(), null);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.delete_session((select id from ids where name = 'flip2')) $$,
  'P0001', 'not_allowed', 'a player who did not log it cannot delete it');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select lives_ok($$ select public.delete_session((select id from ids where name = 'flip2')) $$, 'a group admin can delete a flip');
-- Admins still can't delete someone else's poker session.
reset role;
update public.sessions set status = 'ended', ended_at = now() where id = (select id from ids where name = 'poker');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ select public.delete_session((select id from ids where name = 'poker')) $$,
  'P0001', 'not_allowed', 'a group admin cannot delete someone else''s poker session');
-- An old flips session from before flips were logs can be deleted by its maker.
reset role;
insert into public.sessions (id, group_id, owner_id, created_by, game_kind, status, ended_at)
values ('20000000-0000-0000-0000-000000000099', '10000000-0000-0000-0000-000000000001',
        '00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-00000000000c', 'flips', 'ended', now());
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select lives_ok($$ select public.delete_session('20000000-0000-0000-0000-000000000099') $$, 'an old flips session can be deleted');

-- Bob (who logged it) can delete it like any ended session.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select lives_ok($$ select public.delete_session((select id from ids where name = 'flip')) $$, 'whoever logged it can delete it');
reset role;
select is((select count(*)::int from public.flip_logs), 0, 'deleting the session removes the flip log');

select * from finish();
rollback;
