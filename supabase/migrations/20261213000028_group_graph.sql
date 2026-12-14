-- Group graphs on the Stats tab (Lucas, 2026-12-14): pick one of your groups and see
-- everyone who played in it on the graph. One row per player per finished session in that
-- group, in a time frame, oldest first. Only the group's members can ask, and they already
-- see all of this on the group page and its leaderboard, so nothing new is exposed.
-- Deleted accounts keep their history under the name they had (person_key 'deleted:<name>').

create function public.group_bankroll_series(
  p_group uuid,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns table (
  person_key text,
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
begin
  if not private.is_group_member(p_group) then
    raise exception 'not_member';
  end if;

  return query
    select coalesce(sp.user_id::text, 'deleted:' || sp.display_name),
           sp.user_id,
           coalesce(pr.display_name, sp.display_name),
           coalesce(sp.user_id = v_me, false),
           s.id, s.ended_at, g.id, g.name, g.currency, g.is_personal,
           sum(r.result_cents)::bigint
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
      left join public.profiles pr on pr.id = sp.user_id and pr.deleted_at is null
     where s.group_id = p_group
       and s.status = 'ended'
       and (p_from is null or s.ended_at >= p_from)
       and (p_to is null or s.ended_at < p_to)
     group by sp.user_id, sp.display_name, pr.display_name, s.id, s.ended_at, g.id, g.name, g.currency, g.is_personal
     order by s.ended_at, s.id;
end;
$$;

revoke all on function public.group_bankroll_series(uuid, timestamptz, timestamptz) from public, anon;
grant execute on function public.group_bankroll_series(uuid, timestamptz, timestamptz) to authenticated;
