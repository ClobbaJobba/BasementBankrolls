-- Claiming a guest's history, and a member's or guest's full history in a group.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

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
insert into public.group_guests (id, group_id, display_name) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Big Mike'),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Lefty');
-- One finished night: Alice and Big Mike. One more with Dave and Lefty. A live one with Alice.
insert into public.sessions (id, group_id, owner_id, game_kind, status, name, started_at, ended_at) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'poker_cash', 'ended', 'Opening night', now() - interval '9 days', now() - interval '8 days'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'poker_cash', 'ended', 'Second night', now() - interval '2 days', now() - interval '1 day'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'poker_cash', 'live', null, now(), null);
insert into public.session_players (id, session_id, user_id, guest_id, display_name, cash_out_cents, cash_out_approved, is_live) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', null, 'Alice', 1000, true, false),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', null, '40000000-0000-0000-0000-000000000001', 'Big Mike', 5000, true, false),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000d', null, 'Dave', 0, true, false),
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000002', null, '40000000-0000-0000-0000-000000000002', 'Lefty', 0, true, false),
  ('30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', null, 'Alice', null, false, true);
insert into public.buy_ins (session_id, player_id, amount_cents, approved) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 3000, true),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 2000, true),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 1000, true);
insert into public.session_results (session_id, player_id, game_kind, result_cents) values
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'poker_cash', -2000),
  ('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000002', 'poker_cash', 2000);

create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
end;
$$;

-- History
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is((select results ->> 'poker_cash' from public.member_history('10000000-0000-0000-0000-000000000001', p_guest => '40000000-0000-0000-0000-000000000001')), '2000', 'any member can read a guest''s history');
select is((select details -> 'poker_cash' ->> 'buyInCents' from public.member_history('10000000-0000-0000-0000-000000000001', p_guest => '40000000-0000-0000-0000-000000000001')), '3000', 'with what they bought in for');
select is((select details -> 'poker_cash' ->> 'cashOutCents' from public.member_history('10000000-0000-0000-0000-000000000001', p_guest => '40000000-0000-0000-0000-000000000001')), '5000', 'and their cash-out');
select is((select array_agg(title) from public.member_history('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a')), array['Opening night'], 'a live session is not history yet');
select throws_ok($$ select * from public.member_history('10000000-0000-0000-0000-000000000001') $$, 'not_allowed', 'you have to say whose');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select throws_ok($$ select * from public.member_history('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a') $$, 'not_allowed', 'outsiders cannot read it');

-- Claims
select throws_ok($$ select public.claim_guest('40000000-0000-0000-0000-000000000001') $$, 'not_found', 'outsiders cannot claim a guest');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select throws_ok($$ select public.claim_guest('40000000-0000-0000-0000-000000000002') $$, 'both_in_session', 'you cannot claim a guest you sat with');
select lives_ok($$ select public.claim_guest('40000000-0000-0000-0000-000000000001') $$, 'a member claims a guest');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select is((select count(*)::int from public.guest_claims), 0, 'other members do not see claims');
select throws_ok($$ insert into public.guest_claims (group_id, user_id, guest_id) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', '40000000-0000-0000-0000-000000000001') $$, '42501', null, 'claims only go through the function');
select throws_ok($$ select public.drop_guest_claim('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d') $$, 'not_allowed', 'a member cannot drop someone else''s claim');
select public.claim_guest('40000000-0000-0000-0000-000000000002');
select public.claim_guest('40000000-0000-0000-0000-000000000001');
select is((select array_agg(guest_id::text) from public.guest_claims), array['40000000-0000-0000-0000-000000000001'], 'claiming again replaces your claim');
select throws_ok($$ select public.merge_guest('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c') $$, 'not_allowed', 'you cannot confirm your own claim');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select is((select count(*)::int from public.guest_claims), 2, 'the owner sees every claim');
select lives_ok($$ select public.drop_guest_claim('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000d') $$, 'the owner says no to one');
select is(public.merge_guest('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c'), 1, 'and confirms the other');
select is((select count(*)::int from public.guest_claims), 0, 'which settles the claim');
select is((select array_agg(title) from public.member_history('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c')), array['Opening night'], 'and the night is now in their history');

select * from finish();
rollback;
