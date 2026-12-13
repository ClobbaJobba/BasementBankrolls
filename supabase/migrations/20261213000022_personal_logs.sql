-- Personal logs (Lucas, 2026-12-13): cash games you played outside the app's groups,
-- entered by hand after the fact from the new Logs tab.
--
-- Each person gets one hidden "personal" group, made the first time they save a log.
-- A personal log is an ended poker session in that group with one player (you), so it
-- reuses everything sessions already have: your Bankroll totals, your player post on the
-- feed for friends and followers, photos, and "hide from followers". Personal groups never
-- show in the Groups tab, can't be joined, and never make group posts.
--
-- Start and end times are optional. Without them, the log is stored with started_at equal
-- to ended_at (midday on the day played), which the app shows as just the date.

alter table public.groups add column is_personal boolean not null default false;
create unique index groups_one_personal_per_owner on public.groups (owner_id) where is_personal;
comment on column public.groups.is_personal is 'A hidden group holding one person''s personal logs.';

-- Your personal group, made on first use.
create function private.my_personal_group()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_group uuid;
begin
  select id into v_group from public.groups where owner_id = v_me and is_personal;
  if found then
    return v_group;
  end if;
  insert into public.groups (name, owner_id, currency, invite_token, is_personal)
  values ('Personal', v_me, 'USD', private.new_invite_token(), true)
  returning id into v_group;
  insert into public.group_members (group_id, user_id, role) values (v_group, v_me, 'owner');
  -- Joining a group follows it; a personal group makes no group posts, so unfollow.
  delete from public.group_follows where group_id = v_group;
  return v_group;
end;
$$;

-- Create (p_session null) or update one of your personal logs. Returns its session id.
create function public.save_personal_log(
  p_session uuid,
  p_name text,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_buy_in_cents bigint,
  p_cash_out_cents bigint,
  p_note text,
  p_hidden boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_group uuid := private.my_personal_group();
  v_name text := private.clean_text(p_name, 60);
  v_note text := private.clean_text(p_note, 2000);
  v_session uuid := p_session;
  v_player uuid;
  v_display text;
begin
  if v_name is null then
    raise exception 'name_required';
  end if;
  if p_started_at is null or p_ended_at is null or p_ended_at < p_started_at then
    raise exception 'invalid_times';
  end if;
  if p_buy_in_cents is null or p_buy_in_cents <= 0 or p_cash_out_cents is null or p_cash_out_cents < 0 then
    raise exception 'invalid_amount';
  end if;
  select display_name into v_display from public.profiles where id = v_me;

  if v_session is null then
    insert into public.sessions (group_id, owner_id, game_kind, status, started_at, ended_at, name)
    values (v_group, v_me, 'poker_cash', 'ended', p_started_at, p_ended_at, v_name)
    returning id into v_session;
    insert into public.session_players
      (session_id, user_id, display_name, is_live, cash_out_cents, cash_out_approved, log, hidden_from_profile)
    values (v_session, v_me, v_display, false, p_cash_out_cents, true, v_note, coalesce(p_hidden, false))
    returning id into v_player;
  else
    perform 1 from public.sessions where id = v_session and group_id = v_group for update;
    if not found then
      raise exception 'not_allowed';
    end if;
    update public.sessions
       set name = v_name, started_at = p_started_at, ended_at = p_ended_at
     where id = v_session;
    update public.session_players
       set cash_out_cents = p_cash_out_cents, log = v_note, hidden_from_profile = coalesce(p_hidden, false)
     where session_id = v_session and user_id = v_me
    returning id into v_player;
    delete from public.buy_ins where player_id = v_player;
  end if;

  insert into public.buy_ins (session_id, player_id, amount_cents, entered_by, approved)
  values (v_session, v_player, p_buy_in_cents, v_me, true);
  insert into public.session_results (session_id, player_id, game_kind, result_cents)
  values (v_session, v_player, 'poker_cash', p_cash_out_cents - p_buy_in_cents)
  on conflict (player_id, game_kind) do update set result_cents = excluded.result_cents;
  return v_session;
end;
$$;

-- Personal groups can't be joined by code.
create or replace function public.request_to_join(p_token text)
returns table (group_id uuid, group_name text, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups;
begin
  select * into v_group from public.groups g
   where upper(g.invite_token) = private.clean_invite_code(p_token) and not g.is_personal;
  if not found then
    raise exception 'invalid_invite';
  end if;
  if exists (select 1 from public.group_members m where m.group_id = v_group.id and m.user_id = v_user) then
    return query select v_group.id, v_group.name, 'member'::text;
    return;
  end if;
  if exists (select 1 from public.blocks where blocker_id = v_group.owner_id and blocked_id = v_user) then
    raise exception 'invalid_invite';  -- same message as a bad code, so the block isn't revealed
  end if;
  insert into public.group_join_requests (group_id, user_id) values (v_group.id, v_user)
  on conflict do nothing;
  return query select v_group.id, v_group.name, 'requested'::text;
end;
$$;

-- Your totals now say which come from personal logs, for the Stats filter.
drop function public.my_totals(timestamptz, timestamptz);
create function public.my_totals(p_from timestamptz default null, p_to timestamptz default null)
returns table (group_id uuid, group_name text, currency char(3), game_kind text, result_cents bigint, is_personal boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name, g.currency, r.game_kind, sum(r.result_cents)::bigint, g.is_personal
    from public.session_results r
    join public.session_players sp on sp.id = r.player_id
    join public.sessions s on s.id = sp.session_id
    join public.groups g on g.id = s.group_id
   where sp.user_id = auth.uid() and s.status = 'ended'
     and (p_from is null or s.ended_at >= p_from)
     and (p_to is null or s.ended_at < p_to)
   group by g.id, g.name, g.currency, r.game_kind, g.is_personal;
$$;

revoke all on function private.my_personal_group() from public;
grant execute on function private.my_personal_group() to authenticated;
revoke all on function public.save_personal_log(uuid, text, timestamptz, timestamptz, bigint, bigint, text, boolean) from public, anon;
grant execute on function public.save_personal_log(uuid, text, timestamptz, timestamptz, bigint, bigint, text, boolean) to authenticated;
revoke all on function public.my_totals(timestamptz, timestamptz) from public, anon;
grant execute on function public.my_totals(timestamptz, timestamptz) to authenticated;
