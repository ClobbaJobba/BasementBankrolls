-- Phone notifications: who gets what, and that they never get in the way.
begin;
create extension if not exists pgtap with schema extensions;

select plan(39);

insert into auth.users (id, email)
  select ('00000000-0000-0000-0000-00000000000' || x)::uuid, x || '@test.local' from unnest(array['a','b','c','d']) x;
insert into public.profiles (id, username, display_name) values
  ('00000000-0000-0000-0000-00000000000a', 'alice', 'Alice'),
  ('00000000-0000-0000-0000-00000000000b', 'bob', 'Bob'),
  ('00000000-0000-0000-0000-00000000000c', 'carol', 'Carol'),
  ('00000000-0000-0000-0000-00000000000d', 'dave', 'Dave');
insert into public.groups (id, name, owner_id, invite_token) values
  ('10000000-0000-0000-0000-000000000001', 'Friday', '00000000-0000-0000-0000-00000000000a', 'ABC234');
insert into public.group_members (group_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'owner'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b', 'member'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000c', 'member');

create function pg_temp.uid(p text) returns uuid language sql immutable as $$ select ('00000000-0000-0000-0000-00000000000' || p)::uuid $$;
create function pg_temp.act_as(p_user text) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
end;
$$;
create function pg_temp.sid() returns uuid language sql security definer as $$ select id from public.sessions order by started_at desc limit 1 $$;
create function pg_temp.seat(p text) returns uuid language sql security definer as $$
  select id from public.session_players where session_id = pg_temp.sid() and user_id = pg_temp.uid(p) $$;
-- Everything sent since last asked, one line each: "b: title | text". Runs what waits for the commit first.
create function pg_temp.sent() returns text language plpgsql security definer as $$
declare
  v_out text;
begin
  set constraints all immediate;
  set constraints all deferred;
  select string_agg(format('%s: %s | %s', substring(m ->> 'to' from '\[(.)\]'), m ->> 'title', m ->> 'body'), E'\n' order by q.id, m ->> 'to')
    into v_out from net.http_request_queue q, jsonb_array_elements(convert_from(q.body, 'utf8')::jsonb) m;
  delete from net.http_request_queue;
  return v_out;
end;
$$;
create function pg_temp.last_url() returns text language sql security definer as $$
  select convert_from(body, 'utf8')::jsonb -> 0 -> 'data' ->> 'url' from net.http_request_queue order by id desc limit 1 $$;
grant execute on all functions in schema pg_temp to public;

-- Phones.
select pg_temp.act_as('a'); select lives_ok($$ select public.save_push_token('ExponentPushToken[a]', 'America/New_York') $$, 'a phone is saved');
select throws_ok($$ select public.save_push_token('https://example.com', 'America/New_York') $$, 'P0001', 'invalid_token', 'only an Expo address');
select is((select count(*)::int from public.push_tokens), 0, 'nobody can read them');
select pg_temp.act_as('b'); select public.save_push_token('ExponentPushToken[b]', 'America/Los_Angeles');
select pg_temp.act_as('c'); select public.save_push_token('ExponentPushToken[c]', 'Not/AZone');
select pg_temp.act_as('d'); select public.save_push_token('ExponentPushToken[d]', 'America/New_York');

-- Joining and following.
select public.request_to_join('ABC234');
select is(pg_temp.last_url(), '/group/10000000-0000-0000-0000-000000000001/members', 'it opens the members page');
select is(pg_temp.sent(), 'a: Dave wants to join Friday | Open the group to let them in or say no.', 'the owner hears about a request, members don''t');
select pg_temp.act_as('a'); select public.approve_join_request('10000000-0000-0000-0000-000000000001', pg_temp.uid('d'));
select is(pg_temp.sent(), 'd: You''re in Friday | See who plays, past games and what''s coming up.', 'and they hear they''re in');
select public.follow_user(pg_temp.uid('b'));
select is(pg_temp.sent(), 'b: @alice wants to follow you | They''ll see your results if you say yes.', 'a follow request');
select public.create_group('Mine');
select is(pg_temp.sent(), null, 'making your own group says nothing');

-- A game night, with the time where each phone is.
select set_config('role', 'postgres', true);
insert into public.game_nights (id, group_id, host_id, starts_at, seats, game_kind) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', pg_temp.uid('a'), '2099-01-10 00:30+00', 2, 'poker_cash');
select is(pg_temp.sent(),
  E'b: Game night: Friday | Fri, Jan 9 at 4:30 PM. Are you in?\nc: Game night: Friday | Fri, Jan 9 at 7:30 PM. Are you in?\nd: Game night: Friday | Fri, Jan 9 at 7:30 PM. Are you in?',
  'everyone but the host, in their own time');
select pg_temp.act_as('b'); select public.answer_game_night('20000000-0000-0000-0000-000000000001', 'in');
select pg_temp.act_as('c'); select public.answer_game_night('20000000-0000-0000-0000-000000000001', 'in');
select pg_temp.act_as('d'); select public.answer_game_night('20000000-0000-0000-0000-000000000001', 'in');
select is(pg_temp.sent(), null, 'answers are quiet');
select pg_temp.act_as('b'); select public.answer_game_night('20000000-0000-0000-0000-000000000001', 'out');
select is(pg_temp.sent(), 'd: You''ve got a seat: Friday | Someone dropped out, so you''re in for Fri, Jan 9 at 7:30 PM.', 'the next in line gets the seat');
select public.answer_game_night('20000000-0000-0000-0000-000000000001', 'in');
select public.answer_game_night('20000000-0000-0000-0000-000000000001', 'maybe');
select is(pg_temp.sent(), null, 'someone leaving the waiting list frees no seat');
select set_config('role', 'postgres', true);
select set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('a'))::text, true);
update public.game_nights set starts_at = '2099-01-11 00:30+00';
select is(pg_temp.sent(),
  E'b: New time: Friday | It''s now Sat, Jan 10 at 4:30 PM.\nc: New time: Friday | It''s now Sat, Jan 10 at 7:30 PM.\nd: New time: Friday | It''s now Sat, Jan 10 at 7:30 PM.', 'a new time');
update public.game_nights set note = 'Bring snacks';
select is(pg_temp.sent(), null, 'a new note is quiet');
select pg_temp.act_as('a'); select public.cancel_game_night('20000000-0000-0000-0000-000000000001');
select is(pg_temp.sent(),
  E'b: Called off: Friday | The game on Sat, Jan 10 at 4:30 PM isn''t happening.\nc: Called off: Friday | The game on Sat, Jan 10 at 7:30 PM isn''t happening.\nd: Called off: Friday | The game on Sat, Jan 10 at 7:30 PM isn''t happening.', 'called off');

-- A live game: Alice hosts and holds the bank, Bob co-hosts.
select public.start_session('10000000-0000-0000-0000-000000000001', p_settings => '{"payments": ["cash", "app", "owed"]}', p_playing => false);
select pg_temp.act_as('b'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('c'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('d'); select public.join_session(pg_temp.sid());
select pg_temp.act_as('a'); select public.set_cohost(pg_temp.sid(), pg_temp.uid('b'), true);
select public.set_credit_limit('10000000-0000-0000-0000-000000000001', 10000, pg_temp.uid('c'));
select is(pg_temp.sent(), null, 'starting and joining are quiet');
select pg_temp.act_as('c'); select public.add_buy_in(pg_temp.seat('c'), 5000, p_paid_by => 'cash');
select is(pg_temp.last_url(), null, 'it waits until the buy-in is all there');
select is(pg_temp.sent(), E'a: Carol bought in for $50.00 | Approve it in Friday.\nb: Carol bought in for $50.00 | Approve it in Friday.', 'whoever runs the game hears about a buy-in');
select public.add_buy_in(pg_temp.seat('c'), 123450, p_paid_by => 'app');
select is(pg_temp.sent(), 'a: Carol bought in for $1,234.50 | Check the money arrived, then confirm it in Friday.', 'only the bank for money sent to it');
select public.add_buy_in(pg_temp.seat('c'), 4000, p_paid_by => 'owed');
select pg_temp.sent();
select pg_temp.act_as('b'); select public.add_buy_in(pg_temp.seat('b'), 5000, p_paid_by => 'cash');
select is(pg_temp.sent(), 'a: Bob bought in for $50.00 | Approve it in Friday.', 'a co-host can''t approve their own');
select pg_temp.act_as('a'); select public.add_buy_in(pg_temp.seat('d'), 2000, p_paid_by => 'cash');
select is(pg_temp.sent(), null, 'one the host enters is approved already');

-- Muted.
select pg_temp.act_as('b'); select public.set_push_muted(array['live']);
select is((select muted from public.push_settings), array['live'], 'you can read your own settings');
select throws_ok($$ select public.set_push_muted(array['spam']) $$, 'P0001', 'invalid_kind', 'only the kinds there are');
select pg_temp.act_as('d'); select public.set_cash_out(pg_temp.seat('d'), 3000);
select is(pg_temp.sent(), 'a: Dave cashed out for $30.00 | Approve it in Friday.', 'a cash-out, but not to someone who switched them off');
select pg_temp.act_as('b'); select public.set_push_muted('{}');

-- The bank changes hands.
select pg_temp.act_as('a');
select public.approve_buy_ins(pg_temp.seat('b')); select public.approve_buy_ins(pg_temp.seat('c'));
select set_config('role', 'postgres', true);
update public.buy_ins set approved = true;
select pg_temp.act_as('a'); select public.change_bank(pg_temp.sid(), pg_temp.uid('b'), 10000, 'cash');
select is(pg_temp.sent(), 'b: Take over the bank from Alice? | They''re sending you $100.00. Check it arrived, then answer in Friday.', 'the new bank is asked');
select pg_temp.act_as('b');
select public.answer_bank_change((select id from public.bank_changes), 'not_arrived');
select is(pg_temp.sent(), 'a: Bob hasn''t got the money yet | Sort it out between you. The bank moves when they say it arrived.', 'the old bank hears it hasn''t come');
select public.answer_bank_change((select id from public.bank_changes), 'done');
select is(pg_temp.sent(), 'a: Bob is the bank now | They said the money arrived.', 'and when it has');
select pg_temp.act_as('a'); select public.transfer_session_owner(pg_temp.sid(), pg_temp.uid('b'));
select is(pg_temp.sent(), 'b: You''re the host now | Friday, live now.', 'being made the host');

-- Ending with money owed, then paying it.
select set_config('role', 'postgres', true);
update public.session_players set cash_out_cents = 0, cash_out_approved = true, is_live = false where session_id = pg_temp.sid();
update public.session_players set cash_out_cents = (select sum(amount_cents) from public.buy_ins where session_id = pg_temp.sid()) where id = pg_temp.seat('d');
select pg_temp.act_as('b'); select public.end_session(pg_temp.sid(), true);
select is(pg_temp.sent(), 'c: You owe Bob $40.00 | From the game in Friday. Mark it paid once you''ve sent it.', 'whoever owes hears it');
select public.remind_debt((select id from public.list_debts() limit 1));
select is(pg_temp.sent(), 'c: Bob sent a reminder | You owe them $40.00 from Friday.', 'a reminder');
select public.remind_debt((select id from public.list_debts() limit 1));
select is(pg_temp.sent(), null, 'not twice in a row');
select pg_temp.act_as('c'); select public.pay_debt((select id from public.list_debts() limit 1), 4000, 'app');
select is(pg_temp.sent(), 'b: Carol says they paid you $40.00 | Check it arrived, then confirm it in Friday.', 'the person owed is asked to confirm');

-- Phones that no longer have the app are forgotten.
select set_config('role', 'postgres', true);
delete from private.push_requests;
insert into private.push_requests (request_id, tokens) values (-1, array['ExponentPushToken[b]', 'ExponentPushToken[c]']);
insert into net._http_response (id, status_code, content) values
  (-1, 200, '{"data": [{"status": "ok", "id": "x"}, {"status": "error", "details": {"error": "DeviceNotRegistered"}}]}');
select private.forget_dead_push_tokens();
select is((select string_agg(token, ' ' order by token) from public.push_tokens), 'ExponentPushToken[a] ExponentPushToken[b] ExponentPushToken[d]', 'only the dead one goes');
select is((select count(*)::int from private.push_requests), 0, 'and the answer is done with');

-- A phone follows whoever signs in on it, and signing out stops it.
select pg_temp.act_as('d'); select public.save_push_token('ExponentPushToken[a]', 'America/New_York');
select set_config('role', 'postgres', true);
select is((select user_id from public.push_tokens where token = 'ExponentPushToken[a]'), pg_temp.uid('d'), 'a phone belongs to whoever is signed in');
select pg_temp.act_as('b'); select public.remove_push_token('ExponentPushToken[a]'); select public.remove_push_token('ExponentPushToken[b]');
select set_config('role', 'postgres', true);
select is((select count(*)::int from public.push_tokens), 2, 'you can only remove your own');

-- If sending breaks, what somebody did still counts.
alter table private.push_requests add check (false) not valid;
select pg_temp.act_as('d'); select lives_ok($$ select public.follow_user(pg_temp.uid('c')) $$, 'a broken sender never stops anything');
select set_config('role', 'postgres', true);
select is((select count(*)::int from public.follows where follower_id = pg_temp.uid('d')), 1, 'and it was saved');
select ok(not has_function_privilege('authenticated', 'private.notify(uuid[], text, text, text, text, timestamptz)', 'execute'), 'nobody can send one themselves');

select * from finish();
rollback;
