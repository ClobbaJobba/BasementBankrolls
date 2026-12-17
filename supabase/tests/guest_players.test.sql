-- Guest players: adding them, seating them, their results, and merging them into an account.
begin;
create extension if not exists pgtap with schema extensions;

select plan(20);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local'),
  ('00000000-0000-0000-0000-00000000000d', 'd@test.local'),
  ('00000000-0000-0000-0000-00000000000e', 'e@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave'),
  ('00000000-0000-0000-0000-00000000000e', 'eve', 'Eve');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d', 'member');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.seat(p_user text) returns uuid language sql as $$
  select id from public.session_players where user_id = p_user::uuid and is_live;
$$;

-- Carol (a member) adds a guest; adding the same name again returns the same guest.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
create temp table g as select * from public.add_guest('10000000-0000-0000-0000-000000000001', '  Bob   Smith ');
grant select on g to authenticated;
select is((select display_name from g), 'Bob Smith', 'a member adds a guest, with spaces tidied');
select is((select id from public.add_guest('10000000-0000-0000-0000-000000000001', 'bob smith')), (select id from g),
  'the same name (any case) is the same guest');
select throws_ok($$ select public.add_guest('10000000-0000-0000-0000-000000000001', '   ') $$, 'P0001', 'invalid_name',
  'a guest needs a name');

-- Eve isn't in the group.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select throws_ok($$ select public.add_guest('10000000-0000-0000-0000-000000000001', 'Zed') $$, 'P0001', 'not_allowed',
  'non-members cannot add guests');
select is((select count(*)::int from public.group_guests), 0, 'non-members cannot see the group''s guests');
select is((select count(*)::int from public.my_guests()), 0, 'and my_guests lists none for them');

-- Alice hosts a session; only she can seat the guest.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table s as select * from public.start_session('10000000-0000-0000-0000-000000000001');
grant select on s to authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select public.join_session((select id from s));
select throws_ok($$ select public.add_guest_to_session((select id from s), (select id from g)) $$, 'P0001', 'not_allowed',
  'only the host seats a guest');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table gs as select * from public.add_guest_to_session((select id from s), (select id from g));
grant select on gs to authenticated;
select is((select display_name from gs), 'Bob Smith', 'the host seats the guest under their name');
select is((select id from public.add_guest_to_session((select id from s), (select id from g))), (select id from gs),
  'seating the guest again returns the same seat');

-- The host enters the guest's numbers; they are approved straight away.
select public.add_buy_in(pg_temp.seat('00000000-0000-0000-0000-00000000000a'), 2000);
select public.add_buy_in((select id from gs), 2000);
select public.add_buy_in((select id from gs), 1000);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.add_buy_in((select id from gs), 500) $$, 'P0001', 'not_allowed',
  'other players cannot enter a guest''s numbers');
select public.add_buy_in(pg_temp.seat('00000000-0000-0000-0000-00000000000c'), 2000);
select public.set_cash_out(pg_temp.seat('00000000-0000-0000-0000-00000000000c'), 1000);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.approve_buy_ins((select id from public.session_players where user_id = '00000000-0000-0000-0000-00000000000c'));
select public.approve_cash_out((select id from public.session_players where user_id = '00000000-0000-0000-0000-00000000000c'));
select public.set_cash_out((select id from gs), 5000);
select public.set_cash_out(pg_temp.seat('00000000-0000-0000-0000-00000000000a'), 1000);
select lives_ok($$ select public.end_session((select id from s)) $$, 'a session with a guest ends like any other');

select is((select result_cents from public.my_guests() where id = (select id from g)), 2000::bigint,
  'the guest''s result is saved and listed');
select is((select sessions_played from public.my_guests() where id = (select id from g)), 1, 'with one session played');
select is((select result_cents from public.group_leaderboard('10000000-0000-0000-0000-000000000001')
            where display_name = 'Bob Smith'), 2000::bigint, 'the guest is on the leaderboard');

-- Merging: only owners and admins, into a member who didn't sit in the same session.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select throws_ok($$ select public.merge_guest((select id from g), '00000000-0000-0000-0000-00000000000d') $$,
  'P0001', 'not_allowed', 'members cannot merge guests');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.merge_guest((select id from g), '00000000-0000-0000-0000-00000000000e') $$,
  'P0001', 'not_member', 'a guest only merges into someone in the group');
select throws_ok($$ select public.merge_guest((select id from g), '00000000-0000-0000-0000-00000000000c') $$,
  'P0001', 'both_in_session', 'a guest cannot merge into someone who played the same session');
select is(public.merge_guest((select id from g), '00000000-0000-0000-0000-00000000000d'), 1,
  'the owner merges the guest into Dave');
reset role;
select is((select count(*)::int from public.group_guests), 0, 'the guest is deleted');
select is((select r.result_cents from public.session_results r join public.session_players sp on sp.id = r.player_id
            where sp.user_id = '00000000-0000-0000-0000-00000000000d'), 2000::bigint,
  'Dave now has the guest''s result');

select * from finish();
rollback;
