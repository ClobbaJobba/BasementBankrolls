-- Task 7: live sessions (start, join, buy-ins, chip stacks, flips).
--
-- Who can change what:
--   * While a session is live, players change their own numbers; the session owner can
--     change anyone's.
--   * After a session ends, only the session owner can still fix numbers (Task 8
--     recomputes the saved results when they do).

-- The session a player row belongs to, locked for the rest of the transaction so two
-- edits to the same session happen one after the other.
create function private.player_session(p_player uuid)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
begin
  select s.* into v_session
    from public.session_players p
    join public.sessions s on s.id = p.session_id
   where p.id = p_player
     for update of s;
  if not found then
    raise exception 'not_in_session';
  end if;
  return v_session;
end;
$$;

-- Raises not_allowed / session_ended unless the caller may edit this player's numbers.
create function private.check_can_edit_player(p_session public.sessions, p_player uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_is_owner boolean := p_session.owner_id = auth.uid();
  v_is_self boolean;
begin
  select (user_id = auth.uid()) into v_is_self from public.session_players where id = p_player;
  if p_session.status = 'ended' and not v_is_owner then
    raise exception 'session_ended';
  end if;
  if not (v_is_owner or coalesce(v_is_self, false)) then
    raise exception 'not_allowed';
  end if;
end;
$$;

-- Hook for Task 8: after the owner edits an ended session, its saved results are redone.
create function private.after_session_edit(p_session public.sessions)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  null; -- replaced in Task 8
end;
$$;

-- Turn the "one live session per user" index violation into a friendly error.
create function private.add_player(p_session uuid, p_user uuid)
returns public.session_players
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player public.session_players;
begin
  select * into v_player from public.session_players where session_id = p_session and user_id = p_user;
  if found then
    return v_player;
  end if;
  begin
    insert into public.session_players (session_id, user_id, display_name)
    select p_session, p.id, p.display_name from public.profiles p where p.id = p_user
    returning * into v_player;
  exception when unique_violation then
    raise exception 'already_in_live_session';
  end;
  return v_player;
end;
$$;

-- Start a session in a group. The caller owns it and joins as the first player.
create function public.start_session(
  p_group uuid, p_game_kind text default 'poker_cash', p_settings jsonb default '{}'::jsonb
)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_role text := private.my_group_role(p_group);
  v_starters text;
  v_session public.sessions;
begin
  if v_role is null then
    raise exception 'not_allowed';
  end if;
  select session_starters into v_starters from public.groups where id = p_group;
  if v_starters = 'admins' and v_role not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
  if not exists (select 1 from public.game_kinds where key = p_game_kind and not is_side_game) then
    raise exception 'unknown_game';
  end if;
  insert into public.sessions (group_id, owner_id, game_kind, settings)
  values (p_group, v_user, p_game_kind, coalesce(p_settings, '{}'::jsonb))
  returning * into v_session;
  perform private.add_player(v_session.id, v_user);
  return v_session;
end;
$$;

-- Join a live session in one of your groups. Joining again returns your existing seat.
create function public.join_session(p_session uuid)
returns public.session_players
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_session public.sessions;
begin
  select * into v_session from public.sessions where id = p_session;
  if not found or private.my_group_role(v_session.group_id) is null then
    raise exception 'not_allowed';
  end if;
  if v_session.status <> 'live' then
    raise exception 'session_ended';
  end if;
  return private.add_player(p_session, v_user);
end;
$$;

create function public.add_buy_in(p_player uuid, p_amount_cents bigint)
returns public.buy_ins
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_buy_in public.buy_ins;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_edit_player(v_session, p_player);
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'invalid_amount';
  end if;
  insert into public.buy_ins (session_id, player_id, amount_cents, entered_by)
  values (v_session.id, p_player, p_amount_cents, auth.uid())
  returning * into v_buy_in;
  perform private.after_session_edit(v_session);
  return v_buy_in;
end;
$$;

create function public.remove_buy_in(p_buy_in uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player uuid;
  v_session public.sessions;
begin
  perform private.require_user();
  select player_id into v_player from public.buy_ins where id = p_buy_in;
  if not found then
    raise exception 'not_found';
  end if;
  v_session := private.player_session(v_player);
  perform private.check_can_edit_player(v_session, v_player);
  delete from public.buy_ins where id = p_buy_in;
  perform private.after_session_edit(v_session);
end;
$$;

-- Submit a final chip stack (the cash-out). The player is then no longer "live".
create function public.set_cash_out(p_player uuid, p_amount_cents bigint)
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
  perform private.check_can_edit_player(v_session, p_player);
  if p_amount_cents is null or p_amount_cents < 0 then
    raise exception 'invalid_amount';
  end if;
  update public.session_players set cash_out_cents = p_amount_cents, is_live = false
   where id = p_player
  returning * into v_row;
  perform private.after_session_edit(v_session);
  return v_row;
end;
$$;

-- Record a flip. Either flip player, or the session owner, can record it.
create function public.record_flip(
  p_session uuid, p_player_a uuid, p_player_b uuid, p_amount_cents bigint, p_winner uuid
)
returns public.flips
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_flip public.flips;
  v_in_flip boolean;
begin
  perform private.require_user();
  select * into v_session from public.sessions where id = p_session for update;
  if not found or private.my_group_role(v_session.group_id) is null then
    raise exception 'not_allowed';
  end if;
  if p_player_a is null or p_player_b is null or p_player_a = p_player_b
     or p_winner is null or p_winner not in (p_player_a, p_player_b)
     or (select count(*) from public.session_players
          where session_id = p_session and id in (p_player_a, p_player_b)) <> 2 then
    raise exception 'invalid_flip';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'invalid_amount';
  end if;
  select exists (
    select 1 from public.session_players
     where id in (p_player_a, p_player_b) and user_id = auth.uid()
  ) into v_in_flip;
  if v_session.status = 'ended' and v_session.owner_id <> auth.uid() then
    raise exception 'session_ended';
  end if;
  if not (v_session.owner_id = auth.uid() or v_in_flip) then
    raise exception 'not_allowed';
  end if;
  insert into public.flips (session_id, player_a_id, player_b_id, amount_cents, winner_id, entered_by)
  values (p_session, p_player_a, p_player_b, p_amount_cents, p_winner, auth.uid())
  returning * into v_flip;
  perform private.after_session_edit(v_session);
  return v_flip;
end;
$$;

create function public.delete_flip(p_flip uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_flip public.flips;
  v_session public.sessions;
begin
  perform private.require_user();
  select * into v_flip from public.flips where id = p_flip;
  if not found then
    raise exception 'not_found';
  end if;
  select * into v_session from public.sessions where id = v_flip.session_id for update;
  if v_session.status = 'ended' and v_session.owner_id <> auth.uid() then
    raise exception 'session_ended';
  end if;
  if not (v_session.owner_id = auth.uid() or exists (
    select 1 from public.session_players
     where id in (v_flip.player_a_id, v_flip.player_b_id) and user_id = auth.uid()
  )) then
    raise exception 'not_allowed';
  end if;
  delete from public.flips where id = p_flip;
  perform private.after_session_edit(v_session);
end;
$$;

-- The session you're currently live in, if any (for the "you're in a game" banner).
create function public.my_live_session()
returns table (session_id uuid, group_id uuid, group_name text, started_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.group_id, g.name, s.started_at
    from public.session_players p
    join public.sessions s on s.id = p.session_id
    join public.groups g on g.id = s.group_id
   where p.user_id = auth.uid() and p.is_live and s.status = 'live'
   limit 1;
$$;

-- Live updates: send changes to these tables to subscribed phones. Row-level security
-- still applies, so phones only hear about sessions in their own groups.
alter publication supabase_realtime add table public.sessions, public.session_players, public.buy_ins, public.flips;

-- Permissions: signed-in users only.
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.start_session(uuid, text, jsonb)', 'public.join_session(uuid)',
    'public.add_buy_in(uuid, bigint)', 'public.remove_buy_in(uuid)',
    'public.set_cash_out(uuid, bigint)',
    'public.record_flip(uuid, uuid, uuid, bigint, uuid)', 'public.delete_flip(uuid)',
    'public.my_live_session()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

revoke all on function private.player_session(uuid) from public;
revoke all on function private.check_can_edit_player(public.sessions, uuid) from public;
revoke all on function private.after_session_edit(public.sessions) from public;
revoke all on function private.add_player(uuid, uuid) from public;
