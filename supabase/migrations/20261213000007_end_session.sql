-- Task 8: ending a session and saving results.
--
-- How it stays game-agnostic: each game type can provide two functions, found by name:
--   private.compute_results_<kind>(session uuid) returns table (player_id uuid, result_cents bigint)
--       Required. Each player's profit or loss in that game for the session.
--   private.ready_to_end_<kind>(session uuid, confirm_mismatch boolean) returns void
--       Optional. Raises an error code if the session can't end yet.
-- end_session and the recompute step only ever call these by name, so a new game type
-- (say blackjack) adds its own two functions and nothing shared changes.

-- Which game types a session uses: its main game plus every side game (matches the app's
-- gamesForSession).
create function private.session_game_kinds(p_session uuid)
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select s.game_kind from public.sessions s where s.id = p_session
  union
  select k.key from public.game_kinds k where k.is_side_game;
$$;

-- Rewrites session_results for one session from scratch. Safe to call any number of times.
create function private.recompute_results(p_session uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  delete from public.session_results where session_id = p_session;
  for v_kind in select private.session_game_kinds(p_session) loop
    if to_regprocedure(format('private.compute_results_%s(uuid)', v_kind)) is null then
      raise exception 'unknown_game';
    end if;
    execute format(
      'insert into public.session_results (session_id, player_id, game_kind, result_cents)
       select $1, r.player_id, $2, r.result_cents from private.compute_results_%s($1) r',
      v_kind
    ) using p_session, v_kind;
  end loop;
end;
$$;

-- Poker cash game -----------------------------------------------------------

-- Result = final chip stack minus everything bought in. Every player gets a row (even 0).
create function private.compute_results_poker_cash(p_session uuid)
returns table (player_id uuid, result_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         coalesce(p.cash_out_cents, 0)
           - coalesce((select sum(b.amount_cents) from public.buy_ins b where b.player_id = p.id), 0)::bigint
    from public.session_players p
   where p.session_id = p_session;
$$;

-- Everyone needs a chip stack, and the chip stacks should add up to the buy-ins
-- (unless the owner confirms the difference, e.g. someone miscounted).
create function private.ready_to_end_poker_cash(p_session uuid, p_confirm_mismatch boolean)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_missing text;
  v_in bigint;
  v_out bigint;
begin
  select string_agg(display_name, ', ' order by created_at) into v_missing
    from public.session_players where session_id = p_session and cash_out_cents is null;
  if v_missing is not null then
    raise exception 'players_not_cashed_out' using detail = v_missing;
  end if;
  select coalesce(sum(amount_cents), 0) into v_in from public.buy_ins where session_id = p_session;
  select coalesce(sum(cash_out_cents), 0) into v_out from public.session_players where session_id = p_session;
  if v_in <> v_out and not coalesce(p_confirm_mismatch, false) then
    raise exception 'ledger_mismatch' using detail = (v_out - v_in)::text;
  end if;
end;
$$;

-- Flips ---------------------------------------------------------------------

-- Each flip: the winner gains the amount, the loser loses it. Only players in a flip get a row.
create function private.compute_results_flips(p_session uuid)
returns table (player_id uuid, result_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select x.player_id, sum(x.delta)::bigint
    from (
      select f.player_a_id as player_id,
             case when f.winner_id = f.player_a_id then f.amount_cents else -f.amount_cents end as delta
        from public.flips f where f.session_id = p_session
      union all
      select f.player_b_id,
             case when f.winner_id = f.player_b_id then f.amount_cents else -f.amount_cents end
        from public.flips f where f.session_id = p_session
    ) x
   group by x.player_id;
$$;

-- Ending --------------------------------------------------------------------

create function public.end_session(p_session uuid, p_confirm_mismatch boolean default false)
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

-- The owner can still fix mistakes after a session ends (see check_can_edit_player);
-- when they do, the saved results are recomputed so stats stay correct.
create or replace function private.after_session_edit(p_session public.sessions)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_session.status = 'ended' then
    perform private.recompute_results(p_session.id);
  end if;
end;
$$;

-- session_results joins Realtime so screens refresh when a session ends.
alter publication supabase_realtime add table public.session_results;

revoke all on function private.session_game_kinds(uuid) from public;
revoke all on function private.recompute_results(uuid) from public;
revoke all on function private.compute_results_poker_cash(uuid) from public;
revoke all on function private.ready_to_end_poker_cash(uuid, boolean) from public;
revoke all on function private.compute_results_flips(uuid) from public;
revoke all on function private.after_session_edit(public.sessions) from public;
revoke all on function public.end_session(uuid, boolean) from public, anon;
grant execute on function public.end_session(uuid, boolean) to authenticated;
