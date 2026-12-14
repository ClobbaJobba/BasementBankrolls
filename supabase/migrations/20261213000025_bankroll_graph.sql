-- Bankroll graphs on the Stats tab (Lucas, 2026-12-13).
-- One row per person per finished session in a time frame, so the app can draw each
-- person's running bankroll. You always get your own rows; you can add up to 4 friends.
-- Friends already see every session you played on your profile, so this shows them
-- nothing new. Anyone who isn't your friend (or has a block either way) is refused.
-- Filtering by All / Groups / Personal or by one group happens on the phone, from
-- group_id and is_personal.

create function public.bankroll_series(
  p_friends uuid[] default '{}',
  p_from timestamptz default null,
  p_to timestamptz default null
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
  if cardinality(v_friends) > 4 then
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
     group by sp.user_id, p.display_name, s.id, s.ended_at, g.id, g.name, g.currency, g.is_personal
     order by s.ended_at, s.id;
end;
$$;

revoke all on function public.bankroll_series(uuid[], timestamptz, timestamptz) from public, anon;
grant execute on function public.bankroll_series(uuid[], timestamptz, timestamptz) to authenticated;
