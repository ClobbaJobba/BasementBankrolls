-- Compare your bankroll with up to 10 friends at once on the Stats graph (Lucas, 2026-12-17).
-- Was 4. Nothing else about bankroll_series changes: friends only, no blocks.

create or replace function public.bankroll_series(
  p_friends uuid[] default '{}',
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_game_kind text default null
)
returns table (
  user_id uuid,
  display_name text,
  is_me boolean,
  session_id uuid,
  ended_at timestamptz,
  group_id uuid,
  group_name text,
  currency char(3),
  is_personal boolean,
  result_cents bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_friends uuid[] := array(select distinct f from unnest(coalesce(p_friends, '{}')) f where f is distinct from v_me);
  v_friend uuid;
begin
  if cardinality(v_friends) > 10 then
    raise exception 'too_many_people';
  end if;
  foreach v_friend in array v_friends loop
    if v_friend is null
       or not private.are_friends(v_me, v_friend)
       or private.blocked_between(v_me, v_friend) then
      raise exception 'not_friends';
    end if;
  end loop;

  return query
    select sp.user_id, p.display_name, sp.user_id = v_me, s.id, s.ended_at,
           g.id, g.name, g.currency, g.is_personal, sum(r.result_cents)::bigint
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
      join public.profiles p on p.id = sp.user_id
     where sp.user_id = any (v_friends || v_me)
       and s.status = 'ended'
       and (p_from is null or s.ended_at >= p_from)
       and (p_to is null or s.ended_at < p_to)
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.user_id, p.display_name, s.id, s.ended_at, g.id, g.name, g.currency, g.is_personal
     order by s.ended_at, s.id;
end;
$$;
