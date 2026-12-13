-- Second round of phone-test feedback:
--   1. A session ends only when every buy-in and cash-out is approved AND the cash-outs add
--      up exactly to the buy-ins. There is no "end anyway" any more.
--   2. Buy-ins get the same approval as cash-outs. Once the host has approved a buy-in or a
--      cash-out, only the host can change or remove it; players can't.

-- Buy-in approval -------------------------------------------------------------------

alter table public.buy_ins add column approved boolean not null default false;
comment on column public.buy_ins.approved is 'True once the session''s host has approved it. Host entries are approved straight away.';
-- Buy-ins made before approvals existed count as approved.
update public.buy_ins set approved = true;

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
  insert into public.buy_ins (session_id, player_id, amount_cents, entered_by, approved)
  values (v_session.id, p_player, p_amount_cents, auth.uid(), v_session.owner_id = auth.uid())
  returning * into v_buy_in;
  perform private.after_session_edit(v_session);
  return v_buy_in;
end;
$$;

-- Players can only take back a buy-in the host hasn't approved yet.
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
  perform private.check_can_edit_player(v_session, v_buy_in.player_id);
  if v_buy_in.approved and v_session.owner_id is distinct from auth.uid() then
    raise exception 'already_approved';
  end if;
  delete from public.buy_ins where id = p_buy_in;
  perform private.after_session_edit(v_session);
end;
$$;

-- The host approves every pending buy-in of one player.
create function public.approve_buy_ins(p_player uuid)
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
  if v_session.owner_id is distinct from auth.uid() then
    raise exception 'not_allowed';
  end if;
  update public.buy_ins set approved = true where player_id = p_player and not approved;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.approve_buy_ins(uuid) from public, anon;
grant execute on function public.approve_buy_ins(uuid) to authenticated;

-- Cash-outs: once approved, only the host can change them.
create or replace function public.set_cash_out(p_player uuid, p_amount_cents bigint)
returns public.session_players
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_row public.session_players;
  v_is_host boolean;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_edit_player(v_session, p_player);
  perform private.require_game(v_session, 'poker_cash');
  v_is_host := v_session.owner_id = auth.uid();
  if not v_is_host and (select cash_out_approved from public.session_players where id = p_player) then
    raise exception 'already_approved';
  end if;
  if p_amount_cents is null or p_amount_cents < 0 then
    raise exception 'invalid_amount';
  end if;
  update public.session_players
     set cash_out_cents = p_amount_cents,
         is_live = false,
         cash_out_approved = v_is_host
   where id = p_player
  returning * into v_row;
  perform private.after_session_edit(v_session);
  return v_row;
end;
$$;

-- Strict ending ---------------------------------------------------------------------

-- p_confirm_mismatch is kept so end_session's call stays the same, but it's ignored now:
-- the numbers must add up.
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
  select string_agg(distinct p.display_name, ', ') into v_names
    from public.buy_ins b join public.session_players p on p.id = b.player_id
   where b.session_id = p_session and not b.approved;
  if v_names is not null then
    raise exception 'buy_ins_not_approved' using detail = v_names;
  end if;
  select string_agg(display_name, ', ' order by created_at) into v_names
    from public.session_players where session_id = p_session and not cash_out_approved;
  if v_names is not null then
    raise exception 'cash_outs_not_approved' using detail = v_names;
  end if;
  select coalesce(sum(amount_cents), 0) into v_in from public.buy_ins where session_id = p_session;
  select coalesce(sum(cash_out_cents), 0) into v_out from public.session_players where session_id = p_session;
  if v_in <> v_out then
    raise exception 'ledger_mismatch' using detail = (v_out - v_in)::text;
  end if;
end;
$$;
