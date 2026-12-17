-- Rivals (Lucas, 2026-12-17): for everyone you've sat at a table with, add up only the
-- sessions you both played. "Who does better when you're both there": your head-to-head
-- record (who finished ahead), both nets, and your biggest nights either way.
--
-- Rules, from the recap/tiers/rivalry design doc:
--   * Only sessions in groups you're still a member of, so nothing shows here that you
--     can't already see on those session pages (the same rule as group_bankroll_series).
--   * Personal logs never count (you're the only player).
--   * A block either way hides the person. Deleted accounts are left out (they can't be tapped).
--   * Currencies are kept apart. A tie is the same result to the cent.
--   * With a game type, only that game's results count; without one, a session's games are
--     added together, like the rest of Stats.

-- One row per shared finished session per opponent: both results.
create function private.shared_sessions(
  p_me uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_game_kind text
)
returns table (
  other_id uuid,
  session_id uuid,
  title text,
  started_at timestamptz,
  ended_at timestamptz,
  group_id uuid,
  group_name text,
  currency char(3),
  my_cents bigint,
  their_cents bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select sp.session_id, sum(r.result_cents)::bigint as cents
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
     where sp.user_id = p_me
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.session_id
  ),
  theirs as (
    select sp.session_id, sp.user_id, sum(r.result_cents)::bigint as cents
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
     where sp.session_id in (select m.session_id from mine m)
       and sp.user_id is not null
       and sp.user_id <> p_me
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.session_id, sp.user_id
  )
  select t.user_id, s.id,
         coalesce(nullif(trim(s.name), ''), gp.name, g.name),
         s.started_at, s.ended_at, g.id, g.name, g.currency, m.cents, t.cents
    from mine m
    join theirs t on t.session_id = m.session_id
    join public.sessions s on s.id = m.session_id
    join public.groups g on g.id = s.group_id
    join public.profiles pr on pr.id = t.user_id and pr.deleted_at is null
    left join public.game_presets gp on gp.id = s.preset_id
   where s.status = 'ended'
     and not g.is_personal
     and exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id = p_me)
     and (p_from is null or s.ended_at >= p_from)
     and (p_to is null or s.ended_at < p_to)
     and not private.blocked_between(p_me, t.user_id);
$$;

revoke all on function private.shared_sessions(uuid, timestamptz, timestamptz, text) from public, anon, authenticated;

-- Everyone you've played with in [from, to): one row per person per currency, most played first.
create function public.rivals(
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_game_kind text default null
)
returns table (
  user_id uuid,
  display_name text,
  username text,
  avatar_url text,
  currency char(3),
  sessions integer,
  wins integer,
  losses integer,
  ties integer,
  my_net_cents bigint,
  their_net_cents bigint,
  -- Your best night against them (how far ahead you finished), null if you never beat them.
  best_margin_cents bigint,
  -- Your worst night against them (negative), null if they never beat you.
  worst_margin_cents bigint,
  last_played_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  return query
    select x.other_id, pr.display_name, pr.username::text, pr.avatar_url, x.currency,
           count(*)::int,
           count(*) filter (where x.my_cents > x.their_cents)::int,
           count(*) filter (where x.my_cents < x.their_cents)::int,
           count(*) filter (where x.my_cents = x.their_cents)::int,
           sum(x.my_cents)::bigint,
           sum(x.their_cents)::bigint,
           max(x.my_cents - x.their_cents) filter (where x.my_cents > x.their_cents),
           min(x.my_cents - x.their_cents) filter (where x.my_cents < x.their_cents),
           max(x.ended_at)
      from private.shared_sessions(v_me, p_from, p_to, p_game_kind) x
      join public.profiles pr on pr.id = x.other_id
     group by x.other_id, pr.display_name, pr.username, pr.avatar_url, x.currency
     order by count(*) desc, max(x.ended_at) desc, pr.display_name;
end;
$$;

-- Every session you and one other person both played in [from, to), oldest first, with both
-- results: the rivalry screen's graph and list.
create function public.rivalry_sessions(
  p_other uuid,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_game_kind text default null
)
returns table (
  session_id uuid,
  title text,
  started_at timestamptz,
  ended_at timestamptz,
  group_id uuid,
  group_name text,
  currency char(3),
  my_result_cents bigint,
  their_result_cents bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if p_other is null
     or p_other = v_me
     or not exists (select 1 from public.profiles where id = p_other and deleted_at is null)
     or private.blocked_between(v_me, p_other) then
    raise exception 'invalid_user';
  end if;

  return query
    select x.session_id, x.title, x.started_at, x.ended_at, x.group_id, x.group_name, x.currency,
           x.my_cents, x.their_cents
      from private.shared_sessions(v_me, p_from, p_to, p_game_kind) x
     where x.other_id = p_other
     order by x.ended_at, x.session_id;
end;
$$;

revoke all on function public.rivals(timestamptz, timestamptz, text) from public, anon;
grant execute on function public.rivals(timestamptz, timestamptz, text) to authenticated;
revoke all on function public.rivalry_sessions(uuid, timestamptz, timestamptz, text) from public, anon;
grant execute on function public.rivalry_sessions(uuid, timestamptz, timestamptz, text) to authenticated;
