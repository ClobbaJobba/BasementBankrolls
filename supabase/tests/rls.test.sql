-- Task 3: who can see what (row-level security). Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(17);

-- Setup as the database owner (bypasses RLS): users A, B, C; group G owned by A with
-- member B; C is in no group. One session with A and B, a buy-in, a flip and a result.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol');
insert into public.groups (id, name, owner_id, invite_token)
values ('10000000-0000-0000-0000-000000000001', 'Friday Night', '00000000-0000-0000-0000-00000000000a', 'tok1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member');
insert into public.sessions (id, group_id, owner_id)
values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a');
insert into public.session_players (id, session_id, user_id, display_name) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Alice'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'Bob');
insert into public.buy_ins (session_id, player_id, amount_cents, entered_by)
values ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 2000, '00000000-0000-0000-0000-00000000000a');
insert into public.flips (session_id, player_a_id, player_b_id, amount_cents, winner_id)
values ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001',
        '30000000-0000-0000-0000-000000000002', 500, '30000000-0000-0000-0000-000000000002');
insert into public.session_results (session_id, player_id, game_kind, result_cents)
values ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', 1000);
insert into public.blocks (blocker_id, blocked_id)
values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000c');

-- Signed out (anon role): sees nothing at all.
set local role anon;
select throws_ok('select count(*) from public.profiles', '42501', null, 'signed-out users cannot read profiles');
select throws_ok('select count(*) from public.groups', '42501', null, 'signed-out users cannot read groups');
reset role;

-- Carol is signed in but in no group.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000c", "role": "authenticated"}';
select is((select count(*)::int from public.profiles), 3, 'signed-in users can see basic profiles (usernames)');
select is((select count(*)::int from public.game_kinds), 2, 'signed-in users can see the list of game types');
select is((select count(*)::int from public.groups), 0, 'a non-member cannot see the group');
select is((select count(*)::int from public.group_members), 0, 'a non-member cannot see the member list');
select is((select count(*)::int from public.sessions), 0, 'a non-member cannot see sessions');
select is((select count(*)::int from public.session_players), 0, 'a non-member cannot see players');
select is((select count(*)::int from public.buy_ins), 0, 'a non-member cannot see buy-ins');
select is((select count(*)::int from public.flips), 0, 'a non-member cannot see flips');
select is((select count(*)::int from public.session_results), 0, 'a non-member cannot see results');
select is((select count(*)::int from public.blocks), 0, 'you cannot see blocks made by other people');
reset role;

-- Bob is a member: sees everything in his group.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000b", "role": "authenticated"}';
select results_eq(
  $$ select (select count(*) from public.groups)::int, (select count(*) from public.group_members)::int,
            (select count(*) from public.sessions)::int, (select count(*) from public.session_players)::int,
            (select count(*) from public.buy_ins)::int, (select count(*) from public.flips)::int,
            (select count(*) from public.session_results)::int $$,
  $$ values (1, 2, 1, 2, 1, 1, 1) $$,
  'a member sees the group, its members, sessions, players, buy-ins, flips and results'
);

-- Nobody can write to the money tables directly; that goes through database functions.
select throws_ok(
  $$ insert into public.buy_ins (session_id, player_id, amount_cents, entered_by)
     values ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 1000,
             '00000000-0000-0000-0000-00000000000b') $$,
  '42501', null,
  'a member cannot insert a buy-in directly'
);
select throws_ok(
  $$ update public.session_players set cash_out_cents = 999999 returning id $$,
  '42501', null,
  'a member cannot change chip stacks directly'
);
select throws_ok(
  $$ delete from public.groups returning id $$,
  '42501', null,
  'a member cannot delete the group directly'
);
reset role;

-- Alice sees her own block.
set local role authenticated;
set local request.jwt.claims = '{"sub": "00000000-0000-0000-0000-00000000000a", "role": "authenticated"}';
select is((select count(*)::int from public.blocks), 1, 'you can see your own blocks');
reset role;

select * from finish();
rollback;
