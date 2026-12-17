-- Personal logs pick a game type (Lucas, 2026-12-17).
--
-- Until now every personal log was poker. The New entry form now has a Game type menu
-- listing every game the app knows, and the log is saved as that kind of session, so it
-- shows up under that game type in Logs and Stats. A personal log is still just what you
-- put in and what you took home, whatever the game: the buy-in is kept as a buy-in and
-- the result is cash-out minus buy-in, counted under the chosen game type.
--
-- p_game_kind defaults to 'poker_cash', so a log saved by an older copy of the app (which
-- doesn't send it) stays poker. Editing a log can change its game type.

drop function public.save_personal_log(uuid, text, timestamptz, timestamptz, bigint, bigint, text);

create function public.save_personal_log(
  p_session uuid,
  p_name text,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_buy_in_cents bigint,
  p_cash_out_cents bigint,
  p_note text,
  p_game_kind text default 'poker_cash'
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
  v_kind text := coalesce(p_game_kind, 'poker_cash');
  v_session uuid := p_session;
  v_player uuid;
  v_display text;
begin
  if v_name is null then
    raise exception 'name_required';
  end if;
  -- Any main game type will do, including log-only ones like flips.
  if not exists (select 1 from public.game_kinds where key = v_kind and not is_side_game) then
    raise exception 'unknown_game';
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
    values (v_group, v_me, v_kind, 'ended', p_started_at, p_ended_at, v_name)
    returning id into v_session;
    insert into public.session_players
      (session_id, user_id, display_name, is_live, cash_out_cents, cash_out_approved, log)
    values (v_session, v_me, v_display, false, p_cash_out_cents, true, v_note)
    returning id into v_player;
  else
    perform 1 from public.sessions where id = v_session and group_id = v_group for update;
    if not found then
      raise exception 'not_allowed';
    end if;
    update public.sessions
       set name = v_name, started_at = p_started_at, ended_at = p_ended_at, game_kind = v_kind
     where id = v_session;
    update public.session_players
       set cash_out_cents = p_cash_out_cents, log = v_note
     where session_id = v_session and user_id = v_me
    returning id into v_player;
    delete from public.buy_ins where player_id = v_player;
    -- The game type may have changed, so the old result goes and the new one replaces it.
    delete from public.session_results where player_id = v_player;
  end if;

  insert into public.buy_ins (session_id, player_id, amount_cents, entered_by, approved)
  values (v_session, v_player, p_buy_in_cents, v_me, true);
  insert into public.session_results (session_id, player_id, game_kind, result_cents)
  values (v_session, v_player, v_kind, p_cash_out_cents - p_buy_in_cents);
  return v_session;
end;
$$;

revoke all on function public.save_personal_log(uuid, text, timestamptz, timestamptz, bigint, bigint, text, text) from public, anon;
grant execute on function public.save_personal_log(uuid, text, timestamptz, timestamptz, bigint, bigint, text, text) to authenticated;
