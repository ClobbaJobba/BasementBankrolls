-- Advanced stats: comeback rate and most rebuys in a session (Lucas, 2026-12-17). Stats needs
-- to know how many times you rebought in each session, so my_results gains rebuys. Like stakes,
-- each game type answers for itself: private.rebuys_<game>(player). A game with no rebuys
-- (flips) has no function and counts 0.

-- Poker: every buy-in after the first is a rebuy.
create function private.rebuys_poker_cash(p_player uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(count(*)::int - 1, 0) from public.buy_ins where player_id = p_player;
$$;

revoke all on function private.rebuys_poker_cash(uuid) from public;

-- The return type changes, so my_results is dropped and made again with rebuys at the end.
drop function public.my_results(timestamptz, timestamptz);

create function public.my_results(p_from timestamptz default null, p_to timestamptz default null)
returns table (
  session_id uuid,
  group_id uuid,
  group_name text,
  is_personal boolean,
  currency char(3),
  game_kind text,
  started_at timestamptz,
  ended_at timestamptz,
  result_cents bigint,
  stake_cents bigint,
  rebuys int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_row record;
  v_stake bigint;
  v_rebuys int;
begin
  for v_row in
    select s.id as sid, g.id as gid, g.name as gname, g.is_personal as personal, g.currency as cur,
           r.game_kind as kind, s.started_at as st, s.ended_at as en, r.result_cents as res, sp.id as player
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
     where sp.user_id = v_me
       and s.status = 'ended'
       and (p_from is null or s.ended_at >= p_from)
       and (p_to is null or s.ended_at < p_to)
     order by s.ended_at, s.id
  loop
    v_stake := 0;
    if to_regprocedure(format('private.stake_%s(uuid)', v_row.kind)) is not null then
      execute format('select private.stake_%s($1)', v_row.kind) into v_stake using v_row.player;
    end if;
    v_rebuys := 0;
    if to_regprocedure(format('private.rebuys_%s(uuid)', v_row.kind)) is not null then
      execute format('select private.rebuys_%s($1)', v_row.kind) into v_rebuys using v_row.player;
    end if;
    session_id := v_row.sid; group_id := v_row.gid; group_name := v_row.gname; is_personal := v_row.personal;
    currency := v_row.cur; game_kind := v_row.kind; started_at := v_row.st; ended_at := v_row.en;
    result_cents := v_row.res; stake_cents := coalesce(v_stake, 0); rebuys := coalesce(v_rebuys, 0);
    return next;
  end loop;
end;
$$;

revoke all on function public.my_results(timestamptz, timestamptz) from public, anon;
grant execute on function public.my_results(timestamptz, timestamptz) to authenticated;
