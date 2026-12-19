-- Chips by colour on buy-ins and cash-outs. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;

select plan(12);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'a@test.local'),
  ('00000000-0000-0000-0000-00000000000b', 'b@test.local'),
  ('00000000-0000-0000-0000-00000000000c', 'c@test.local');
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 't1'),
  ('10000000-0000-0000-0000-000000000002', 'Sunday', '00000000-0000-0000-0000-00000000000c', 't2');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000c', 'owner');

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.player(p_session uuid, p_user text) returns uuid language sql as $$
  select id from public.session_players where session_id = p_session and user_id = p_user::uuid;
$$;

-- Alice starts a game with white chips at $0.25 and red at $1.00; Bob joins.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table s1 as select * from public.start_session('10000000-0000-0000-0000-000000000001', 'poker_cash',
  '{"chips": [{"color": "white", "valueCents": 25, "standardCount": 8}, {"color": "red", "valueCents": 100, "standardCount": 4}]}');
grant select on s1 to authenticated;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.join_session((select id from s1));
create temp table bob as select pg_temp.player((select id from s1), '00000000-0000-0000-0000-00000000000b') as id;
grant select on bob to authenticated;

-- A buy-in by chips keeps its counts.
select is((public.add_buy_in((select id from bob), 600, '{"white": 8, "red": 4}')).chip_counts,
  '{"white": 8, "red": 4}'::jsonb, 'a buy-in keeps the chips counted by colour');
-- A typed buy-in still works, with no counts.
select is((public.add_buy_in((select id from bob), 500)).chip_counts, null, 'a typed buy-in has no counts');

-- Counts must match the amount and the session's chips.
select throws_ok($$ select public.add_buy_in((select id from bob), 700, '{"white": 8, "red": 4}') $$,
  'P0001', 'invalid_chips', 'counts worth a different amount are refused');
select throws_ok($$ select public.add_buy_in((select id from bob), 600, '{"white": 8, "blue": 4}') $$,
  'P0001', 'invalid_chips', 'a colour the game does not play with is refused');
select throws_ok($$ select public.add_buy_in((select id from bob), 600, '{"white": 8, "red": 4.0}') $$,
  'P0001', 'invalid_chips', 'only whole chips count');
select throws_ok($$ select public.add_buy_in((select id from bob), 100, '{"white": -4, "red": 2}') $$,
  'P0001', 'invalid_chips', 'negative counts are refused');
select throws_ok($$ select public.add_buy_in((select id from bob), 600, '[8, 4]') $$,
  'P0001', 'invalid_chips', 'counts must be keyed by colour');

-- Cashing out by chips keeps the counts; $0 with no chips is allowed.
select is((public.set_cash_out((select id from bob), 1150, '{"white": 6, "red": 10}')).cash_out_chips,
  '{"white": 6, "red": 10}'::jsonb, 'a cash-out keeps the chips counted by colour');
select is((public.set_cash_out((select id from bob), 0, '{"white": 0, "red": 0}')).cash_out_cents,
  0::bigint, 'a player with no chips left cashes out $0');
select throws_ok($$ select public.set_cash_out((select id from bob), 500, '{"red": 4}') $$,
  'P0001', 'invalid_chips', 'cash-out counts must match the amount');
-- Typing the cash-out clears the old counts.
select is((public.set_cash_out((select id from bob), 900)).cash_out_chips, null, 'a typed cash-out has no counts');

-- A game without chips can't take counts.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
create temp table s2 as select * from public.start_session('10000000-0000-0000-0000-000000000002');
select throws_ok(format($$ select public.add_buy_in(%L, 100, '{"white": 4}') $$, pg_temp.player((select id from s2), '00000000-0000-0000-0000-00000000000c')),
  'P0001', 'invalid_chips', 'counts are refused when the game has no chips');

select * from finish();
rollback;
