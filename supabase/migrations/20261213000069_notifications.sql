-- Phone notifications (Lucas, 2026-12-31): invites, buy-ins to approve, the bank changing hands
-- and debts. Triggers on the tables decide who hears about what, so every way something can happen
-- is covered. pg_net posts to Expo's push service after the transaction commits, so a slow or
-- failed send never holds up or undoes what somebody did at the table.

create extension if not exists pg_net with schema extensions;

-- Each phone that said yes ------------------------------------------------------------------

create table public.push_tokens (
  -- Expo's address for the app on one phone.
  token text primary key check (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,100}\]$'),
  user_id uuid not null references public.profiles (id) on delete cascade,
  -- For saying when a game is on.
  time_zone text not null,
  updated_at timestamptz not null default now()
);
comment on table public.push_tokens is 'Phones to send notifications to. Only database functions read or write it.';
create index push_tokens_user_idx on public.push_tokens (user_id);

create table public.push_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  -- The kinds they've switched off.
  muted text[] not null default '{}' check (muted <@ array['nights', 'live', 'debts', 'people'])
);
comment on table public.push_settings is 'Which notifications someone has switched off. No row means none.';

-- What was sent to which phones, kept until Expo's answer has been read.
create table private.push_requests (
  request_id bigint primary key,
  tokens text[] not null,
  created_at timestamptz not null default now()
);

alter table public.push_tokens enable row level security;
alter table public.push_settings enable row level security;
alter table private.push_requests enable row level security;
revoke all on public.push_tokens, public.push_settings from anon, authenticated;
revoke all on private.push_requests from public, anon, authenticated;
grant all on public.push_tokens, public.push_settings to service_role;
-- Row-level security has no rule for tokens, so nobody can read one, not even their own.
grant select on public.push_tokens, public.push_settings to authenticated;
create policy "you see your own notification settings" on public.push_settings
  for select to authenticated using (user_id = (select auth.uid()));

-- Forgets phones Expo says no longer have the app.
create function private.forget_dead_push_tokens()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
  for v_row in
    select p.request_id, p.tokens, r.content
      from private.push_requests p join net._http_response r on r.id = p.request_id
     where r.status_code = 200
  loop
    begin
      delete from public.push_tokens t
       using jsonb_array_elements(v_row.content::jsonb -> 'data') with ordinality a (ticket, i)
       where a.ticket -> 'details' ->> 'error' = 'DeviceNotRegistered' and t.token = v_row.tokens[a.i];
    exception when others then
      raise warning 'push answer % not read: %', v_row.request_id, sqlerrm;
    end;
    delete from private.push_requests where request_id = v_row.request_id;
  end loop;
  -- pg_net keeps answers for six hours.
  delete from private.push_requests where created_at < now() - interval '1 day';
end;
$$;

-- The app calls this each time it opens. A phone belongs to whoever is signed in on it.
create function public.save_push_token(p_token text, p_time_zone text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_zone text := (select name from pg_catalog.pg_timezone_names where name = p_time_zone);
begin
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{1,100}\]$' then
    raise exception 'invalid_token';
  end if;
  perform private.forget_dead_push_tokens();
  insert into public.push_tokens (token, user_id, time_zone) values (p_token, v_me, coalesce(v_zone, 'America/New_York'))
  on conflict (token) do update set user_id = excluded.user_id, time_zone = excluded.time_zone, updated_at = now();
end;
$$;

-- Signing out.
create function public.remove_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.push_tokens where token = p_token and user_id = private.require_user();
end;
$$;

create function public.set_push_muted(p_muted text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if p_muted is null or not p_muted <@ array['nights', 'live', 'debts', 'people'] then
    raise exception 'invalid_kind';
  end if;
  insert into public.push_settings (user_id, muted) values (v_me, p_muted)
  on conflict (user_id) do update set muted = excluded.muted;
end;
$$;

-- Sending -----------------------------------------------------------------------------------

-- "$40.00", or "40.00 SEK" for a currency without a sign everyone knows.
create function private.money_text(p_cents bigint, p_currency text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_currency when 'USD' then '$' || a when 'EUR' then '€' || a when 'GBP' then '£' || a else a || ' ' || p_currency end
    from (select to_char(p_cents / 100.0, 'FM999,999,999,990.00') as a) x;
$$;

-- Sends to every phone of these people, leaving out whoever did it and anyone who switched this
-- kind off. {when} in the text becomes p_when in each phone's own time zone. p_url is the screen
-- that opens. Nothing that goes wrong here may undo what somebody was doing.
create function private.notify(p_users uuid[], p_kind text, p_title text, p_body text, p_url text, p_when timestamptz default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_batch record;
  v_request bigint;
begin
  for v_batch in
    select array_agg(m.token order by m.n) as tokens, jsonb_agg(m.message order by m.n) as messages
      from (select t.token, row_number() over (order by t.token) as n,
                   jsonb_build_object(
                     'to', t.token, 'sound', 'default', 'title', p_title,
                     'body', case when p_when is null then p_body
                       else replace(p_body, '{when}', to_char(p_when at time zone t.time_zone, 'Dy, Mon FMDD "at" FMHH12:MI AM')) end,
                     'data', jsonb_build_object('url', p_url)) as message
              from public.push_tokens t
             where t.user_id = any (p_users) and t.user_id is distinct from auth.uid()
               and not exists (select 1 from public.push_settings s where s.user_id = t.user_id and p_kind = any (s.muted))) m
     group by (m.n - 1) / 100  -- Expo takes 100 at a time
  loop
    v_request := net.http_post(url => 'https://exp.host/--/api/v2/push/send', body => v_batch.messages, timeout_milliseconds => 10000);
    insert into private.push_requests (request_id, tokens) values (v_request, v_batch.tokens);
  end loop;
exception when others then
  raise warning 'notification not sent: %', sqlerrm;
end;
$$;

-- A group's name, for the text.
create function private.group_name(p_group uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select name from public.groups where id = p_group;
$$;

-- People: joining and following -------------------------------------------------------------

create function private.notify_join_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.notify(
    array(select user_id from public.group_members where group_id = new.group_id and role in ('owner', 'admin')), 'people',
    format('%s wants to join %s', (select display_name from public.profiles where id = new.user_id), private.group_name(new.group_id)),
    'Open the group to let them in or say no.', format('/group/%s/members', new.group_id));
  return null;
end;
$$;
create trigger notify_join_request after insert on public.group_join_requests
  for each row execute function private.notify_join_request();

-- Let in, or added by an owner or admin.
create function private.notify_new_member()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and exists (select 1 from public.groups where id = new.group_id and not is_personal) then
    perform private.notify(array[new.user_id], 'people', format('You''re in %s', private.group_name(new.group_id)),
      'See who plays, past games and what''s coming up.', format('/group/%s', new.group_id));
  end if;
  return null;
end;
$$;
create trigger notify_new_member after insert on public.group_members
  for each row execute function private.notify_new_member();

create function private.notify_follow_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.blocked_between(new.follower_id, new.followee_id) then
    perform private.notify(array[new.followee_id], 'people',
      format('@%s wants to follow you', (select username from public.profiles where id = new.follower_id)),
      'They''ll see your results if you say yes.', '/requests');
  end if;
  return null;
end;
$$;
create trigger notify_follow_request after insert on public.follows
  for each row when (new.status = 'pending') execute function private.notify_follow_request();

-- Game nights -------------------------------------------------------------------------------

create function private.notify_game_night()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group text := private.group_name(new.group_id);
  v_url text := format('/night/%s', new.id);
  v_coming uuid[];
begin
  if tg_op = 'INSERT' then
    perform private.notify(array(select user_id from public.group_members where group_id = new.group_id), 'nights',
      format('Game night: %s', v_group), '{when}. Are you in?', v_url, new.starts_at);
    return null;
  end if;
  v_coming := array(select user_id from public.game_night_answers where night_id = new.id and answer in ('in', 'maybe'));
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    perform private.notify(v_coming, 'nights', format('Called off: %s', v_group), 'The game on {when} isn''t happening.',
      format('/group/%s', new.group_id), new.starts_at);
  elsif new.status = 'scheduled' and new.starts_at <> old.starts_at then
    perform private.notify(v_coming, 'nights', format('New time: %s', v_group), 'It''s now {when}.', v_url, new.starts_at);
  end if;
  return null;
end;
$$;
create trigger notify_game_night after insert or update of status, starts_at on public.game_nights
  for each row execute function private.notify_game_night();

-- Someone with a seat drops out, so the first person waiting gets it.
create function private.notify_open_seat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_night public.game_nights;
  v_ahead int;
begin
  if tg_op = 'UPDATE' and new.answer = 'in' then
    return null;
  end if;
  select * into v_night from public.game_nights where id = old.night_id;
  if not found or v_night.status <> 'scheduled' or v_night.seats is null or v_night.starts_at < now() then
    return null;
  end if;
  select count(*) into v_ahead from public.game_night_answers a
   where a.night_id = old.night_id and a.answer = 'in' and (a.answered_at, a.user_id) < (old.answered_at, old.user_id);
  if v_ahead < v_night.seats then
    perform private.notify(array(select l.user_id from private.night_line(old.night_id) l where l.place = v_night.seats), 'nights',
      format('You''ve got a seat: %s', private.group_name(v_night.group_id)), 'Someone dropped out, so you''re in for {when}.',
      format('/night/%s', v_night.id), v_night.starts_at);
  end if;
  return null;
end;
$$;
create trigger notify_open_seat after update of answer or delete on public.game_night_answers
  for each row when (old.answer = 'in') execute function private.notify_open_seat();

-- Live games --------------------------------------------------------------------------------

-- Who can say yes to a player's numbers: the bank alone for money sent through an app, else
-- everyone running the game. Never the player themselves.
create function private.approvers(p_session public.sessions, p_player uuid, p_bank_only boolean)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select array(
    select u from (select private.bank_of(p_session)
                   union select p_session.owner_id where not p_bank_only
                   union select user_id from public.session_cohosts where session_id = p_session.id and not p_bank_only) x (u)
     where u is not null and u is distinct from (select user_id from public.session_players where id = p_player));
$$;

-- Waits for the end of the transaction, when how it was paid is there too.
create function private.notify_buy_in()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_app boolean;
begin
  select * into v_session from public.sessions where id = new.session_id and status = 'live';
  if not found or not exists (select 1 from public.buy_ins where id = new.id and not approved) then
    return null;
  end if;
  v_app := exists (select 1 from public.buy_in_payments where buy_in_id = new.id and paid_by = 'app');
  perform private.notify(private.approvers(v_session, new.player_id, v_app), 'live',
    format('%s bought in for %s', (select display_name from public.session_players where id = new.player_id),
           private.money_text(new.amount_cents, (select currency from public.groups where id = v_session.group_id))),
    format(case when v_app then 'Check the money arrived, then confirm it in %s.' else 'Approve it in %s.' end, private.group_name(v_session.group_id)),
    format('/session/%s', v_session.id));
  return null;
end;
$$;
create constraint trigger notify_buy_in after insert on public.buy_ins
  deferrable initially deferred
  for each row when (not new.approved) execute function private.notify_buy_in();

create function private.notify_cash_out()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
begin
  select * into v_session from public.sessions where id = new.session_id and status = 'live';
  if found then
    perform private.notify(private.approvers(v_session, new.id, false), 'live',
      format('%s cashed out for %s', new.display_name,
             private.money_text(new.cash_out_cents, (select currency from public.groups where id = v_session.group_id))),
      format('Approve it in %s.', private.group_name(v_session.group_id)), format('/session/%s', v_session.id));
  end if;
  return null;
end;
$$;
create trigger notify_cash_out after update of cash_out_cents on public.session_players
  for each row when (new.cash_out_cents is not null and not new.cash_out_approved and new.cash_out_cents is distinct from old.cash_out_cents)
  execute function private.notify_cash_out();

create function private.notify_bank_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_from text := (select display_name from public.profiles where id = new.from_user);
  v_to text := (select display_name from public.profiles where id = new.to_user);
  v_url text := format('/session/%s', new.session_id);
begin
  select * into v_session from public.sessions where id = new.session_id;
  if tg_op = 'INSERT' then
    perform private.notify(array[new.to_user], 'live', format('Take over the bank from %s?', v_from),
      case when new.amount_cents > 0 then
        format('They''re sending you %s. Check it arrived, then answer in %s.',
               private.money_text(new.amount_cents, (select currency from public.groups where id = v_session.group_id)), private.group_name(v_session.group_id))
      else format('Open the game in %s to answer.', private.group_name(v_session.group_id)) end, v_url);
  elsif new.status <> old.status then
    perform private.notify(array[new.from_user, new.asked_by], 'live',
      case new.status when 'done' then format('%s is the bank now', v_to)
                      when 'declined' then format('%s doesn''t want to be the bank', v_to)
                      else format('%s hasn''t got the money yet', v_to) end,
      case new.status when 'done' then 'They said the money arrived.'
                      when 'declined' then 'You''re still the bank. Pick someone else, or carry on.'
                      else 'Sort it out between you. The bank moves when they say it arrived.' end, v_url);
  end if;
  return null;
end;
$$;
create trigger notify_bank_change after insert or update of status on public.bank_changes
  for each row execute function private.notify_bank_change();

-- Made the host or the bank by someone else. The new bank answering for themselves already knows.
create function private.notify_handover()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_host uuid := case when new.owner_id is distinct from old.owner_id then new.owner_id end;
  v_bank uuid := case when new.money_mode = 'bank' and private.bank_of(new) is distinct from private.bank_of(old) then private.bank_of(new) end;
  v_body text := format('%s, live now.', private.group_name(new.group_id));
  v_url text := format('/session/%s', new.id);
begin
  if v_host = v_bank then
    perform private.notify(array[v_host], 'live', 'You''re the host and the bank now', v_body, v_url);
  else
    perform private.notify(array[v_host], 'live', 'You''re the host now', v_body, v_url);
    perform private.notify(array[v_bank], 'live', 'You''re the bank now', v_body, v_url);
  end if;
  return null;
end;
$$;
create trigger notify_handover after update of owner_id, bank_id on public.sessions
  for each row when (new.status = 'live') execute function private.notify_handover();

-- Debts -------------------------------------------------------------------------------------

-- Who a debt is owed to.
create function private.debt_creditor(p_debt public.debts, out user_id uuid, out name text)
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_debt.creditor_player_id is null then p_debt.host_id else sp.user_id end,
         case when p_debt.creditor_player_id is null then pr.display_name else sp.display_name end
    from (values (1)) one (x)
    left join public.session_players sp on sp.id = p_debt.creditor_player_id
    left join public.profiles pr on pr.id = p_debt.host_id;
$$;

-- A game ended with money still owed. Waits for the end of the transaction, when it's settled.
create function private.notify_debt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_debt public.debts;
  v_group public.groups;
  v_creditor record;
  v_debtor public.session_players;
  v_amount text;
  v_url text;
begin
  select * into v_debt from public.debts where id = new.id;
  if not found or private.debt_left(v_debt) <= 0 then
    return null;
  end if;
  select g.* into v_group from public.groups g join public.sessions s on s.group_id = g.id where s.id = v_debt.session_id;
  select * into v_creditor from private.debt_creditor(v_debt);
  select * into v_debtor from public.session_players where id = v_debt.debtor_player_id;
  v_amount := private.money_text(private.debt_left(v_debt), v_group.currency);
  v_url := format('/group/%s/debts', v_group.id);
  perform private.notify(array[v_debtor.user_id], 'debts', format('You owe %s %s', coalesce(v_creditor.name, 'the host'), v_amount),
    format('From the game in %s. Mark it paid once you''ve sent it.', v_group.name), v_url);
  if v_debt.kind = 'settle' then
    perform private.notify(array[v_creditor.user_id], 'debts', format('%s owes you %s', v_debtor.display_name, v_amount),
      format('From the game in %s.', v_group.name), v_url);
  end if;
  return null;
end;
$$;
create constraint trigger notify_debt after insert on public.debts
  deferrable initially deferred
  for each row execute function private.notify_debt();

-- Someone says they've paid. One payment can cover several nights, so it's said once, with the total.
create function private.notify_debt_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_debt public.debts;
  v_group public.groups;
  v_total bigint;
begin
  if new.id is distinct from (select id from public.debt_payments where batch_id = new.batch_id order by id limit 1) then
    return null;
  end if;
  select sum(amount_cents) into v_total from public.debt_payments where batch_id = new.batch_id;
  select * into v_debt from public.debts where id = new.debt_id;
  select g.* into v_group from public.groups g join public.sessions s on s.group_id = g.id where s.id = v_debt.session_id;
  perform private.notify(array[(select c.user_id from private.debt_creditor(v_debt) c)], 'debts',
    format('%s says they paid you %s', (select display_name from public.session_players where id = v_debt.debtor_player_id),
           private.money_text(v_total, v_group.currency)),
    format('Check it arrived, then confirm it in %s.', v_group.name), format('/group/%s/debts', v_group.id));
  return null;
end;
$$;
create constraint trigger notify_debt_payment after insert on public.debt_payments
  deferrable initially deferred
  for each row when (not new.confirmed) execute function private.notify_debt_payment();

-- A reminder covers everything they owe you, so it's one notification, twice a day at most.
create function private.notify_debt_reminder()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
  for v_row in
    select sp.user_id, g.id as group_id, g.name as group_name, c.name as creditor,
           private.money_text(sum(private.debt_left(n))::bigint, g.currency) as amount
      from old_debts o
      join public.debts n on n.id = o.id
      join public.sessions s on s.id = n.session_id
      join public.groups g on g.id = s.group_id
      join public.session_players sp on sp.id = n.debtor_player_id
      cross join lateral private.debt_creditor(n) c
     where n.reminded_at is distinct from o.reminded_at and private.debt_left(n) > 0
     group by sp.user_id, g.id, g.name, g.currency, c.name
    having max(o.reminded_at) is null or max(o.reminded_at) < now() - interval '12 hours'
  loop
    perform private.notify(array[v_row.user_id], 'debts', format('%s sent a reminder', v_row.creditor),
      format('You owe them %s from %s.', v_row.amount, v_row.group_name), format('/group/%s/debts', v_row.group_id));
  end loop;
  return null;
end;
$$;
create trigger notify_debt_reminder after update on public.debts
  referencing old table as old_debts
  for each statement execute function private.notify_debt_reminder();

-- Who can call what ---------------------------------------------------------------------------

do $$
declare
  f text;
begin
  foreach f in array array['public.save_push_token(text, text)', 'public.remove_push_token(text)', 'public.set_push_muted(text[])'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array[
    'forget_dead_push_tokens()', 'money_text(bigint, text)', 'notify(uuid[], text, text, text, text, timestamptz)', 'group_name(uuid)',
    'notify_join_request()', 'notify_new_member()', 'notify_follow_request()', 'notify_game_night()', 'notify_open_seat()',
    'approvers(public.sessions, uuid, boolean)', 'notify_buy_in()', 'notify_cash_out()', 'notify_bank_change()', 'notify_handover()',
    'debt_creditor(public.debts)', 'notify_debt()', 'notify_debt_payment()', 'notify_debt_reminder()'] loop
    execute format('revoke all on function private.%s from public', f);
  end loop;
end;
$$;
