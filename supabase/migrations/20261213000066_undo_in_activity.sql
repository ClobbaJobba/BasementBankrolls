-- Undoing from the Activity tab (Lucas, 2026-12-26). An undone buy-in or cash-out keeps its line
-- there, with who approved it and who undid it, so the history keeps when it was entered and its
-- approval. A cash-out can be undone too, which puts the player back in the game.

alter table public.poker_edits
  add column entered_at timestamptz,
  add column was_approved boolean,
  add column approved_by_name text;
comment on column public.poker_edits.entered_at is 'For something undone, when it was first entered. Null on buy-ins removed before this was kept.';
comment on column public.poker_edits.was_approved is 'For something undone, whether it had been approved. Not approved and undone by someone else means it was declined.';

alter table public.poker_edits drop constraint poker_edits_kind_check;
alter table public.poker_edits add constraint poker_edits_kind_check
  check (kind in ('buy_in_removed', 'cash_out_undone', 'cash_out_changed', 'ended_with_difference'));

create function private.log_poker_undo(p_session uuid, p_player uuid, p_kind text, p_cents bigint, p_entered_at timestamptz, p_approved boolean, p_approved_by uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.poker_edits (session_id, player_id, kind, old_cents, edited_by, edited_by_name, entered_at, was_approved, approved_by_name)
  select p_session, p_player, p_kind, p_cents, p.id, p.display_name, p_entered_at, p_approved,
         (select a.display_name from public.profiles a where a.id = p_approved_by)
    from public.profiles p where p.id = auth.uid();
$$;
revoke all on function private.log_poker_undo(uuid, uuid, text, bigint, timestamptz, boolean, uuid) from public;

-- Same as before, but the history keeps the whole line.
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
  perform private.log_poker_undo(v_session.id, v_buy_in.player_id, 'buy_in_removed', v_buy_in.amount_cents,
                                 v_buy_in.created_at, v_buy_in.approved, v_buy_in.approved_by);
  delete from public.buy_ins where id = p_buy_in;
  perform private.after_session_edit(v_session);
end;
$$;

-- Takes a cash-out back while the session is live, so the player is in the game again. Their own
-- until it's approved, after that whoever could approve it. How it was paid out, and anything
-- taken off it for older debts, goes with it (the triggers on cash_out_cents).
create function public.undo_cash_out(p_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_seat public.session_players;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_edit_player(v_session, p_player);
  perform private.require_game(v_session, 'poker_cash');
  if v_session.status <> 'live' then
    raise exception 'session_ended';
  end if;
  select * into v_seat from public.session_players where id = p_player;
  if v_seat.cash_out_cents is null then
    raise exception 'no_cash_out';
  end if;
  if v_seat.cash_out_approved and not private.can_approve_seat(v_session, p_player) then
    raise exception 'already_approved';
  end if;
  -- Cashing out freed them to play somewhere else, and nobody is in two games at once.
  if exists (select 1 from public.session_players
              where id <> p_player and is_live and (user_id = v_seat.user_id or guest_id = v_seat.guest_id)) then
    raise exception 'playing_elsewhere';
  end if;
  perform private.log_poker_undo(v_session.id, p_player, 'cash_out_undone', v_seat.cash_out_cents,
                                 v_seat.cash_out_at, v_seat.cash_out_approved, v_seat.cash_out_approved_by);
  update public.session_players
     set cash_out_cents = null, cash_out_chips = null, is_live = true, cash_out_approved = false, cash_out_approved_by = null
   where id = p_player;
  perform private.after_session_edit(v_session);
end;
$$;
revoke all on function public.undo_cash_out(uuid) from public, anon;
grant execute on function public.undo_cash_out(uuid) to authenticated;
