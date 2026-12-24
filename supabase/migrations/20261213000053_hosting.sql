-- Hosting (Lucas, 2026-12-23).
--  1. Start a session without playing in it. The host has no seat, so no $0 result, and can
--     sit down later with join_session.
--  2. Co-hosts for the night: they run everyone else's numbers and seat guests. Ending,
--     naming and handing over the session stay with the host.
--  3. Every approval says who made it, and a co-host can't approve their own numbers.

-- Co-hosts -------------------------------------------------------------------------------

create table public.session_cohosts (
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  added_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
create index session_cohosts_user_idx on public.session_cohosts (user_id);
alter table public.session_cohosts enable row level security;
create policy "members can read their sessions' co-hosts" on public.session_cohosts
  for select to authenticated using (private.is_session_member(session_id));
grant select on public.session_cohosts to authenticated;
grant all on public.session_cohosts to service_role;
revoke insert, update, delete, truncate, references, trigger on public.session_cohosts from authenticated;
revoke all on public.session_cohosts from anon;
alter publication supabase_realtime add table public.session_cohosts;

-- Who approved a number (null for ones approved before this existed, or not approved).
alter table public.buy_ins add column approved_by uuid references public.profiles (id) on delete set null;
alter table public.session_players add column cash_out_approved_by uuid references public.profiles (id) on delete set null;

-- Whether you run this session's table: its host, or a co-host while it's live (and still
-- in the group). Once it has ended, only the host can change it.
create function private.runs_session(p_session public.sessions)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_session.owner_id = auth.uid(), false)
      or (p_session.status = 'live'
          and private.is_group_member(p_session.group_id)
          and exists (select 1 from public.session_cohosts c where c.session_id = p_session.id and c.user_id = auth.uid()));
$$;

-- Whether what you enter for this seat counts as approved: the host's always does, a
-- co-host's does for anyone but themselves.
create function private.can_approve_seat(p_session public.sessions, p_player uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_session.owner_id = auth.uid(), false)
      or (private.runs_session(p_session)
          and not exists (select 1 from public.session_players where id = p_player and user_id = auth.uid()));
$$;

-- Makes someone in the group a co-host of a live session, or stops them being one. Host only.
create function public.set_cohost(p_session uuid, p_user uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_session public.sessions;
begin
  select * into v_session from public.sessions where id = p_session for update;
  if not found or v_session.owner_id is distinct from v_me then
    raise exception 'not_allowed';
  end if;
  if v_session.status <> 'live' then
    raise exception 'session_ended';
  end if;
  if not coalesce(p_on, false) then
    delete from public.session_cohosts where session_id = p_session and user_id = p_user;
  else
    if p_user = v_me
       or not exists (select 1 from public.group_members where group_id = v_session.group_id and user_id = p_user) then
      raise exception 'invalid_user';
    end if;
    insert into public.session_cohosts (session_id, user_id, added_by) values (p_session, p_user, v_me)
    on conflict do nothing;
  end if;
  -- Phones listening to a session don't hear about deleted rows, so touch the session too.
  update public.sessions set status = status where id = p_session;
end;
$$;

-- Running the table ------------------------------------------------------------------------

-- Same as before, with co-hosts.
create or replace function private.check_can_edit_player(p_session public.sessions, p_player uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_runs boolean := private.runs_session(p_session);
  v_is_self boolean;
begin
  select (user_id = auth.uid()) into v_is_self from public.session_players where id = p_player;
  if p_session.status = 'ended' and not v_runs then
    raise exception 'session_ended';
  end if;
  if not (v_runs or coalesce(v_is_self, false)) then
    raise exception 'not_allowed';
  end if;
end;
$$;

-- Same as before; co-hosts can go past the limits for others, not for themselves.
create or replace function public.add_buy_in(p_player uuid, p_amount_cents bigint, p_chip_counts jsonb default null)
returns public.buy_ins
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_buy_in public.buy_ins;
  v_approves boolean;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_edit_player(v_session, p_player);
  perform private.require_game(v_session, 'poker_cash');
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'invalid_amount';
  end if;
  v_approves := private.can_approve_seat(v_session, p_player);
  if not v_approves then
    if p_amount_cents > (v_session.settings ->> 'maxBuyInCents')::bigint then
      raise exception 'buy_in_above_max';
    end if;
    if p_amount_cents < (v_session.settings ->> 'minBuyInCents')::bigint
       and not exists (select 1 from public.buy_ins where player_id = p_player) then
      raise exception 'buy_in_below_min';
    end if;
  end if;
  perform private.check_chip_counts(v_session, p_chip_counts, p_amount_cents);
  insert into public.buy_ins (session_id, player_id, amount_cents, entered_by, approved, approved_by, chip_counts)
  values (v_session.id, p_player, p_amount_cents, auth.uid(), v_approves, case when v_approves then auth.uid() end, p_chip_counts)
  returning * into v_buy_in;
  perform private.after_session_edit(v_session);
  return v_buy_in;
end;
$$;

create or replace function public.remove_buy_in(p_buy_in uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_buy_in public.buy_ins;
  v_session public.sessions;
begin
  perform private.require_user();
  select * into v_buy_in from public.buy_ins where id = p_buy_in;
  if not found then
    raise exception 'not_found';
  end if;
  v_session := private.player_session(v_buy_in.player_id);
  -- Read it again now the session is locked: it may have just been approved or removed.
  select * into v_buy_in from public.buy_ins where id = p_buy_in;
  if not found then
    raise exception 'not_found';
  end if;
  perform private.check_can_edit_player(v_session, v_buy_in.player_id);
  if v_buy_in.approved and not private.can_approve_seat(v_session, v_buy_in.player_id) then
    raise exception 'already_approved';
  end if;
  delete from public.buy_ins where id = p_buy_in;
  perform private.after_session_edit(v_session);
end;
$$;

create or replace function public.set_cash_out(p_player uuid, p_amount_cents bigint, p_chip_counts jsonb default null)
returns public.session_players
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_row public.session_players;
  v_approves boolean;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_edit_player(v_session, p_player);
  perform private.require_game(v_session, 'poker_cash');
  v_approves := private.can_approve_seat(v_session, p_player);
  if not v_approves and (select cash_out_approved from public.session_players where id = p_player) then
    raise exception 'already_approved';
  end if;
  if p_amount_cents is null or p_amount_cents < 0 then
    raise exception 'invalid_amount';
  end if;
  perform private.check_chip_counts(v_session, p_chip_counts, p_amount_cents);
  update public.session_players
     set cash_out_cents = p_amount_cents,
         cash_out_chips = p_chip_counts,
         is_live = false,
         cash_out_approved = v_approves,
         cash_out_approved_by = case when v_approves then auth.uid() end
   where id = p_player
  returning * into v_row;
  perform private.after_session_edit(v_session);
  return v_row;
end;
$$;

-- Raises unless you may approve this seat's numbers: not_allowed for a player, own_numbers
-- for a co-host's own.
create function private.check_can_approve(p_session public.sessions, p_player uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.runs_session(p_session) then
    raise exception 'not_allowed';
  end if;
  if not private.can_approve_seat(p_session, p_player) then
    raise exception 'own_numbers';
  end if;
end;
$$;

create or replace function public.approve_buy_ins(p_player uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_count integer;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_approve(v_session, p_player);
  update public.buy_ins set approved = true, approved_by = auth.uid() where player_id = p_player and not approved;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

create or replace function public.approve_cash_out(p_player uuid)
returns public.session_players
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_row public.session_players;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_approve(v_session, p_player);
  update public.session_players
     set cash_out_approved_by = case when cash_out_approved then cash_out_approved_by else auth.uid() end,
         cash_out_approved = true
   where id = p_player and cash_out_cents is not null
  returning * into v_row;
  if not found then
    raise exception 'no_cash_out';
  end if;
  return v_row;
end;
$$;

create or replace function public.add_guest_to_session(p_session uuid, p_guest uuid)
returns public.session_players
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_guest public.group_guests;
  v_player public.session_players;
begin
  perform private.require_user();
  select * into v_session from public.sessions where id = p_session for update;
  if not found then
    raise exception 'not_allowed';
  end if;
  if v_session.status <> 'live' and v_session.owner_id = auth.uid() then
    raise exception 'session_ended';
  end if;
  if not private.runs_session(v_session) then
    raise exception 'not_allowed';
  end if;
  select * into v_guest from public.group_guests where id = p_guest;
  if not found or v_guest.group_id <> v_session.group_id then
    raise exception 'not_found';
  end if;
  select * into v_player from public.session_players where session_id = p_session and guest_id = p_guest;
  if found then
    return v_player;
  end if;
  if exists (select 1 from public.session_players where guest_id = p_guest and is_live) then
    raise exception 'guest_in_live_session';
  end if;
  insert into public.session_players (session_id, guest_id, display_name)
  values (p_session, p_guest, v_guest.display_name)
  returning * into v_player;
  return v_player;
end;
$$;

-- Same as before, with co-hosts, and the host can now give up their own empty seat and keep
-- running the session. Nobody else can take the host's seat away.
create or replace function public.remove_seat(p_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_session public.sessions;
  v_player public.session_players;
  v_kind text;
  v_used boolean;
begin
  v_session := private.player_session(p_player);  -- locks the session, so a buy-in can't slip in
  select * into v_player from public.session_players where id = p_player;
  if not found then
    raise exception 'not_in_session';
  end if;
  if v_player.user_id is distinct from v_me
     and (not private.runs_session(v_session) or v_player.user_id = v_session.owner_id) then
    raise exception 'not_allowed';
  end if;
  if v_session.status <> 'live' then
    raise exception 'session_ended';
  end if;
  if v_player.cash_out_cents is not null then
    raise exception 'seat_in_use';
  end if;
  for v_kind in select private.session_game_kinds(v_session.id) loop
    if to_regprocedure(format('private.seat_used_%s(uuid)', v_kind)) is not null then
      execute format('select private.seat_used_%s($1)', v_kind) into v_used using p_player;
      if v_used then
        raise exception 'seat_in_use';
      end if;
    end if;
  end loop;
  delete from public.session_players where id = p_player;
  update public.sessions set status = status where id = v_session.id;
end;
$$;

-- Starting, handing over and ending ----------------------------------------------------------

-- Same as before, plus p_playing: false starts it with no seat for the host.
drop function public.start_session(uuid, text, jsonb, uuid, text);
create function public.start_session(
  p_group uuid,
  p_game_kind text default 'poker_cash',
  p_settings jsonb default '{}'::jsonb,
  p_preset uuid default null,
  p_money_mode text default null,
  p_playing boolean default true
)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_game text := p_game_kind;
  v_settings jsonb := coalesce(p_settings, '{}'::jsonb);
  v_mode text := p_money_mode;
  v_preset public.game_presets;
  v_session public.sessions;
begin
  perform private.check_can_start(p_group);
  if p_preset is not null then
    select * into v_preset from public.game_presets
     where id = p_preset and (owner_id = v_user or group_id = p_group);
    if not found then
      raise exception 'not_found';
    end if;
    v_game := v_preset.game_kind;
    if v_settings = '{}'::jsonb then
      v_settings := v_preset.settings;
    end if;
    v_mode := coalesce(v_mode, v_preset.money_mode);
  end if;
  v_mode := coalesce(v_mode, 'bank');
  perform private.check_money_mode(v_mode);
  perform private.check_main_game(v_game);
  perform private.check_settings(v_game, v_settings);
  insert into public.sessions (group_id, owner_id, game_kind, settings, preset_id, money_mode)
  values (p_group, v_user, v_game, v_settings, p_preset, v_mode)
  returning * into v_session;
  if coalesce(p_playing, true) then
    perform private.add_player(v_session.id, v_user);
  end if;
  return v_session;
end;
$$;

-- Same as before, plus: a co-host can take over without playing. The new host stops being
-- a co-host.
create or replace function public.transfer_session_owner(p_session uuid, p_new_owner uuid)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_session public.sessions;
begin
  select * into v_session from public.sessions where id = p_session for update;
  if not found or not private.is_group_member(v_session.group_id) then
    raise exception 'not_allowed';
  end if;
  if v_session.owner_id is distinct from v_me
     and private.my_group_role(v_session.group_id) not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
  if v_session.status = 'ended' then
    raise exception 'session_ended';
  end if;
  if not exists (select 1 from public.group_members where group_id = v_session.group_id and user_id = p_new_owner)
     or not (exists (select 1 from public.session_players where session_id = p_session and user_id = p_new_owner and is_live)
             or exists (select 1 from public.session_cohosts where session_id = p_session and user_id = p_new_owner)) then
    raise exception 'invalid_new_owner';
  end if;
  delete from public.session_cohosts where session_id = p_session and user_id = p_new_owner;
  update public.sessions set owner_id = p_new_owner where id = p_session returning * into v_session;
  return v_session;
end;
$$;

-- Same as before, plus: a session nobody sat down in can't be ended (it would post an empty
-- game); delete_session cancels it instead.
create or replace function public.end_session(p_session uuid, p_confirm_mismatch boolean default false)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_kind text;
begin
  perform private.require_user();
  select * into v_session from public.sessions where id = p_session for update;
  if not found or not private.is_group_member(v_session.group_id) then
    raise exception 'not_allowed';
  end if;
  if v_session.owner_id is distinct from auth.uid() then
    raise exception 'not_allowed';
  end if;
  if v_session.status = 'ended' then
    raise exception 'session_ended';
  end if;
  if not exists (select 1 from public.session_players where session_id = p_session) then
    raise exception 'no_players';
  end if;

  for v_kind in select private.session_game_kinds(p_session) loop
    if to_regprocedure(format('private.ready_to_end_%s(uuid,boolean)', v_kind)) is not null then
      execute format('select private.ready_to_end_%s($1, $2)', v_kind) using p_session, p_confirm_mismatch;
    end if;
  end loop;

  update public.session_players set is_live = false where session_id = p_session;
  update public.sessions set status = 'ended', ended_at = now()
   where id = p_session
  returning * into v_session;
  perform private.recompute_results(p_session);
  return v_session;
end;
$$;

-- Same as before, plus: a live session with nobody in it can be deleted, by its host too.
create or replace function public.delete_session(p_session uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_session public.sessions;
  v_role text;
  v_logged boolean;
  v_empty boolean;
  v_paths text[];
begin
  select * into v_session from public.sessions where id = p_session for update;
  if not found or not private.is_group_member(v_session.group_id) then
    raise exception 'not_allowed';
  end if;
  v_role := private.my_group_role(v_session.group_id);
  v_empty := v_session.status = 'live' and not exists (select 1 from public.session_players where session_id = p_session);
  select not live_sessions into v_logged from public.game_kinds where key = v_session.game_kind;
  if v_session.created_by is distinct from v_me
     and v_role is distinct from 'owner'
     and not (v_logged and v_role = 'admin')
     and not (v_empty and v_session.owner_id is not distinct from v_me) then
    raise exception 'not_allowed';
  end if;
  if v_session.status = 'live' and not v_empty then
    raise exception 'session_live';  -- end it first
  end if;
  select coalesce(array_agg(path), '{}') into v_paths from public.session_photos where session_id = p_session;
  delete from public.sessions where id = p_session;
  return v_paths;
end;
$$;

-- The live session you're in: one you're playing first, else one you're running or
-- co-hosting without a seat.
create or replace function public.my_live_session()
returns table (session_id uuid, group_id uuid, group_name text, started_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.group_id, g.name, s.started_at
    from public.sessions s
    join public.groups g on g.id = s.group_id
    left join public.session_players p on p.session_id = s.id and p.user_id = auth.uid() and p.is_live
   where s.status = 'live' and (p.id is not null or private.runs_session(s))
   order by (p.id is not null) desc, s.started_at desc
   limit 1;
$$;

-- Same as before, plus: a live session passes to a co-host first, if it has one.
create or replace function public.anonymize_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid;
  v_session public.sessions;
  v_next uuid;
begin
  -- Groups: leave every group; groups they owned pass to an admin, else the
  -- longest-standing member, else are deleted if empty.
  for v_group in select group_id from public.group_members where user_id = p_user and role = 'owner' loop
    delete from public.group_members where group_id = v_group and user_id = p_user;
    perform private.transfer_or_delete_group(v_group);
  end loop;
  delete from public.group_members where user_id = p_user;

  -- Live sessions they started pass to a co-host, else another player, so someone can still
  -- end them. A live session with nobody else in it is just removed.
  for v_session in select * from public.sessions where owner_id = p_user and status = 'live' loop
    select x.user_id into v_next
      from (select c.user_id, 0 as rank, c.created_at
              from public.session_cohosts c
              join public.group_members m on m.group_id = v_session.group_id and m.user_id = c.user_id
             where c.session_id = v_session.id
            union all
            select sp.user_id, 1, sp.created_at
              from public.session_players sp
             where sp.session_id = v_session.id and sp.user_id is not null) x
     where x.user_id <> p_user
     order by x.rank, x.created_at
     limit 1;
    if v_next is null then
      delete from public.sessions where id = v_session.id;
    else
      delete from public.session_cohosts where session_id = v_session.id and user_id = v_next;
      update public.sessions set owner_id = v_next where id = v_session.id;
    end if;
  end loop;

  -- Keep their seats (and so everyone's results) but unlink them.
  update public.session_players set user_id = null, is_live = false where user_id = p_user;

  delete from public.reports where reporter_id = p_user;
  delete from public.blocks where blocker_id = p_user or blocked_id = p_user;
  delete from public.profiles where id = p_user;
end;
$$;

-- Who can call what ----------------------------------------------------------------------------

revoke all on function public.set_cohost(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_cohost(uuid, uuid, boolean) to authenticated;
revoke all on function public.start_session(uuid, text, jsonb, uuid, text, boolean) from public, anon;
grant execute on function public.start_session(uuid, text, jsonb, uuid, text, boolean) to authenticated;
revoke all on function private.runs_session(public.sessions) from public;
revoke all on function private.can_approve_seat(public.sessions, uuid) from public;
revoke all on function private.check_can_approve(public.sessions, uuid) from public;
