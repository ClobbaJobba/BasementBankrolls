-- Task 9: leaderboards and your own up/down.
-- Both read only session_results (saved when a session ends), so they work for any game type.

-- One row per player per game type for a group's ended sessions that started in
-- [p_from, p_to). Null bounds mean "no limit". The app pivots rows into a table and sorts
-- by whichever game (or Combined) is selected. Non-members get no rows.
create function public.group_leaderboard(
  p_group uuid,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns table (user_id uuid, display_name text, sessions_played int, game_kind text, result_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with players as (
    select sp.id, sp.session_id, sp.user_id,
           -- Deleted accounts have no user_id; keep their history under the saved name.
           coalesce(sp.user_id::text, 'deleted:' || sp.display_name) as who,
           coalesce(pr.display_name, sp.display_name) as name
      from public.session_players sp
      join public.sessions s on s.id = sp.session_id
      left join public.profiles pr on pr.id = sp.user_id and pr.deleted_at is null
     where s.group_id = p_group
       and s.status = 'ended'
       and (p_from is null or s.started_at >= p_from)
       and (p_to is null or s.started_at < p_to)
       and private.is_group_member(p_group)
  ),
  played as (
    select who, count(distinct session_id)::int as n from players group by who
  )
  select (array_agg(p.user_id))[1], max(p.name), pl.n, r.game_kind, sum(r.result_cents)::bigint
    from players p
    join public.session_results r on r.player_id = p.id
    join played pl on pl.who = p.who
   group by p.who, pl.n, r.game_kind;
$$;

-- Your own results, per group (groups can use different currencies) and game type.
create function public.my_totals()
returns table (group_id uuid, group_name text, currency char(3), game_kind text, result_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select g.id, g.name, g.currency, r.game_kind, sum(r.result_cents)::bigint
    from public.session_results r
    join public.session_players sp on sp.id = r.player_id
    join public.sessions s on s.id = sp.session_id
    join public.groups g on g.id = s.group_id
   where sp.user_id = auth.uid() and s.status = 'ended'
   group by g.id, g.name, g.currency, r.game_kind;
$$;

revoke all on function public.group_leaderboard(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.group_leaderboard(uuid, timestamptz, timestamptz) to authenticated;
revoke all on function public.my_totals() from public, anon;
grant execute on function public.my_totals() to authenticated;
