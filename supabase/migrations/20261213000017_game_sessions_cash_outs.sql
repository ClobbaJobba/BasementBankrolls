-- Feedback from the first phone test:
--   1. Flips are their own kind of session, not a side game inside poker. Each session plays
--      exactly one game type.
--   2. "Chip stack" becomes the cash-out. Any player can submit their own cash-out, which
--      frees them to join another session straight away; the session's host then approves
--      each one (and can change the amount). A session can't end until every cash-out is
--      approved.

-- 1. One game per session -----------------------------------------------------------

update public.game_kinds set is_side_game = false where key = 'flips';

-- Each game's own actions only work in sessions of that game.
create function private.require_game(p_session public.sessions, p_game_kind text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_session.game_kind is distinct from p_game_kind then
    raise exception 'wrong_game';
  end if;
end;
$$;
revoke all on function private.require_game(public.sessions, text) from public;

create or replace function public.add_buy_in(p_player uuid, p_amount_cents bigint)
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
  perform private.require_game(v_session, 'poker_cash');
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

-- record_flip: same as before, plus the session must be a flips session.
create or replace function public.record_flip(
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
  perform private.require_game(v_session, 'flips');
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
  if v_session.status = 'ended' and v_session.owner_id is distinct from auth.uid() then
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

-- Players in a flips session have nothing to cash out, so they can simply leave, which
-- frees them to join another session. Their flips stay in the session.
create function public.leave_session(p_session uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
begin
  perform private.require_user();
  select * into v_session from public.sessions where id = p_session;
  if not found or not private.is_group_member(v_session.group_id) then
    raise exception 'not_allowed';
  end if;
  if v_session.status = 'ended' then
    raise exception 'session_ended';
  end if;
  perform private.require_game(v_session, 'flips');
  update public.session_players set is_live = false
   where session_id = p_session and user_id = auth.uid() and is_live;
  if not found then
    raise exception 'not_in_session';
  end if;
end;
$$;
revoke all on function public.leave_session(uuid) from public, anon;
grant execute on function public.leave_session(uuid) to authenticated;

-- 2. Cash-outs with host approval -----------------------------------------------------

alter table public.session_players
  add column cash_out_approved boolean not null default false;
comment on column public.session_players.cash_out_cents is 'The cash-out: what the player''s chips were worth when they left (poker).';
comment on column public.session_players.cash_out_approved is 'True once the session''s host has approved the cash-out.';

-- A player submitting their own cash-out leaves the game at once (is_live = false) but
-- waits for the host's approval. When the host enters or changes it, it counts as approved.
create or replace function public.set_cash_out(p_player uuid, p_amount_cents bigint)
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
  perform private.require_game(v_session, 'poker_cash');
  if p_amount_cents is null or p_amount_cents < 0 then
    raise exception 'invalid_amount';
  end if;
  update public.session_players
     set cash_out_cents = p_amount_cents,
         is_live = false,
         cash_out_approved = (v_session.owner_id = auth.uid())
   where id = p_player
  returning * into v_row;
  perform private.after_session_edit(v_session);
  return v_row;
end;
$$;

-- The host approves a submitted cash-out as it is.
create function public.approve_cash_out(p_player uuid)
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
  if v_session.owner_id is distinct from auth.uid() then
    raise exception 'not_allowed';
  end if;
  update public.session_players set cash_out_approved = true
   where id = p_player and cash_out_cents is not null
  returning * into v_row;
  if not found then
    raise exception 'no_cash_out';
  end if;
  return v_row;
end;
$$;
revoke all on function public.approve_cash_out(uuid) from public, anon;
grant execute on function public.approve_cash_out(uuid) to authenticated;

-- Ending a poker session now also needs every cash-out approved.
create or replace function private.ready_to_end_poker_cash(p_session uuid, p_confirm_mismatch boolean)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_names text;
  v_in bigint;
  v_out bigint;
begin
  select string_agg(display_name, ', ' order by created_at) into v_names
    from public.session_players where session_id = p_session and cash_out_cents is null;
  if v_names is not null then
    raise exception 'players_not_cashed_out' using detail = v_names;
  end if;
  select string_agg(display_name, ', ' order by created_at) into v_names
    from public.session_players where session_id = p_session and not cash_out_approved;
  if v_names is not null then
    raise exception 'cash_outs_not_approved' using detail = v_names;
  end if;
  select coalesce(sum(amount_cents), 0) into v_in from public.buy_ins where session_id = p_session;
  select coalesce(sum(cash_out_cents), 0) into v_out from public.session_players where session_id = p_session;
  if v_in <> v_out and not coalesce(p_confirm_mismatch, false) then
    raise exception 'ledger_mismatch' using detail = (v_out - v_in)::text;
  end if;
end;
$$;
