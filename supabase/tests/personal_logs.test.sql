-- Personal logs: your own games outside groups, kept in a hidden personal group.
begin;
create extension if not exists pgtap with schema extensions;

select plan(22);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

-- Alice logs a night at the casino: in for $200, out with $350.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table log1 as
  select public.save_personal_log(null, '  Bellagio 1/2 ', '2026-12-12T20:00:00Z', '2026-12-13T01:00:00Z', 20000, 35000, 'Ran hot') as id;
grant select on log1 to authenticated;
reset role;
select is((select count(*)::int from public.groups where is_personal and owner_id = '00000000-0000-0000-0000-00000000000a'), 1,
  'her personal group is made on first use');
select is((select count(*)::int from public.group_follows gf join public.groups g on g.id = gf.group_id where g.is_personal), 0,
  'and is not followed, so it makes no group posts');
select is((select name from public.sessions where id = (select id from log1)), 'Bellagio 1/2', 'the log keeps its trimmed name');
select is((select status from public.sessions where id = (select id from log1)), 'ended', 'and is a finished session');
select is((select result_cents from public.session_results r join public.session_players sp on sp.id = r.player_id
            where sp.session_id = (select id from log1)), 15000::bigint, 'her result is cash-out minus buy-in');
select is((select log from public.session_players where session_id = (select id from log1)), 'Ran hot', 'with her note');

-- A second log, with no times, reuses the same personal group.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.save_personal_log(null, 'Home game', '2026-12-10T12:00:00Z', '2026-12-10T12:00:00Z', 10000, 4000, null);
reset role;
select is((select count(*)::int from public.groups where is_personal), 1, 'one personal group per person');

-- Both count in her totals, marked personal.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select sum(result_cents)::bigint from public.my_totals() where is_personal), 9000::bigint, 'personal logs add up in my_totals');

-- Editing replaces the numbers and the result.
select public.save_personal_log((select id from log1), 'Bellagio 1/2', '2026-12-12T20:00:00Z', '2026-12-13T01:00:00Z', 30000, 35000, null);
reset role;
select is((select sum(amount_cents)::bigint from public.buy_ins b join public.session_players sp on sp.id = b.player_id
            where sp.session_id = (select id from log1)), 30000::bigint, 'an edit replaces the buy-in');
select is((select result_cents from public.session_results r join public.session_players sp on sp.id = r.player_id
            where sp.session_id = (select id from log1)), 5000::bigint, 'and the result');
select is((select log from public.session_players where session_id = (select id from log1)), null, 'a blank note clears it');

-- A log can be any game type. Without one (an older app) it's poker.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table log2 as
  select public.save_personal_log(null, 'Flip night', '2026-12-11T12:00:00Z', '2026-12-11T12:00:00Z', 2000, 6000, null, 'flips') as id;
grant select on log2 to authenticated;
reset role;
select is((select game_kind from public.sessions where id = (select id from log2)), 'flips', 'a log is saved as the game type picked');
select is((select game_kind || ' ' || result_cents from public.session_results r join public.session_players sp on sp.id = r.player_id
            where sp.session_id = (select id from log2)), 'flips 4000', 'and its result counts under that game type');
select is((select game_kind from public.sessions where id = (select id from log1)), 'poker_cash', 'a log saved without a game type is poker');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.save_personal_log((select id from log2), 'Flip night', '2026-12-11T12:00:00Z', '2026-12-11T12:00:00Z', 2000, 6000, null, 'poker_cash');
reset role;
select is((select game_kind from public.sessions where id = (select id from log2)), 'poker_cash', 'an edit can change the game type');
select is((select string_agg(game_kind, ',') from public.session_results r join public.session_players sp on sp.id = r.player_id
            where sp.session_id = (select id from log2)), 'poker_cash', 'and moves the result, leaving no old one behind');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.save_personal_log(null, 'X', now(), now(), 100, 0, null, 'blackjack') $$, 'P0001', 'unknown_game',
  'the game type must be one the app knows');

-- The rules.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select throws_ok($$ select public.save_personal_log(null, '  ', now(), now(), 100, 0, null) $$, 'P0001', 'name_required', 'a log needs a name');
select throws_ok($$ select public.save_personal_log(null, 'X', now(), now() - interval '1 hour', 100, 0, null) $$, 'P0001', 'invalid_times',
  'it cannot end before it starts');
select throws_ok($$ select public.save_personal_log(null, 'X', now(), now(), 0, 0, null) $$, 'P0001', 'invalid_amount', 'the buy-in must be more than 0');

-- Bob can't edit Alice's log, and she can delete it.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.save_personal_log((select id from log1), 'Mine now', now(), now(), 100, 0, null) $$, 'P0001', 'not_allowed',
  'nobody else can edit your log');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.delete_session((select id from log1)) $$, 'you can delete your own log');

select * from finish();
rollback;
