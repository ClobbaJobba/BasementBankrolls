-- Rivalries with guests (Lucas, 2026-12-19): "Make sure you are able to do rivalry with
-- guest accounts too you have played with." A guest gets the same head-to-head as a person:
-- only the sessions you both played, your record, both nets and your best and worst nights.
-- The guest page also lists the guest's own sessions.
--
-- The same rules as rivals (..._rivals.sql): only groups you're still in, never personal
-- logs, only finished sessions, currencies kept apart, a tie is the same result to the cent.
-- A guest belongs to one group, so you can only see guests of groups you're in.

-- Whether the signed-in person can see this guest: they're in the guest's group.
create function private.can_see_guest(p_me uuid, p_guest uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.group_guests gg
      join public.group_members gm on gm.group_id = gg.group_id and gm.user_id = p_me
     where gg.id = p_guest
  );
$$;

-- One row per shared finished session per guest: both results.
create function private.shared_guest_sessions(
  p_me uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_game_kind text
)
returns table (
  guest_id uuid,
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
    select sp.session_id, sp.guest_id, sum(r.result_cents)::bigint as cents
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
     where sp.session_id in (select m.session_id from mine m)
       and sp.guest_id is not null
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.session_id, sp.guest_id
  )
  select t.guest_id, s.id,
         coalesce(nullif(trim(s.name), ''), gp.name, g.name),
         s.started_at, s.ended_at, g.id, g.name, g.currency, m.cents, t.cents
    from mine m
    join theirs t on t.session_id = m.session_id
    join public.sessions s on s.id = m.session_id
    join public.groups g on g.id = s.group_id
    left join public.game_presets gp on gp.id = s.preset_id
   where s.status = 'ended'
     and not g.is_personal
     and exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id = p_me)
     and (p_from is null or s.ended_at >= p_from)
     and (p_to is null or s.ended_at < p_to);
$$;

revoke all on function private.can_see_guest(uuid, uuid) from public, anon, authenticated;
revoke all on function private.shared_guest_sessions(uuid, timestamptz, timestamptz, text) from public, anon, authenticated;

-- Every guest you've played with in [from, to): one row per guest per currency, like rivals.
create function public.guest_rivals(
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_game_kind text default null
)
returns table (
  guest_id uuid,
  display_name text,
  currency char(3),
  sessions integer,
  wins integer,
  losses integer,
  ties integer,
  my_net_cents bigint,
  their_net_cents bigint,
  best_margin_cents bigint,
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
    select x.guest_id, gg.display_name, x.currency,
           count(*)::int,
           count(*) filter (where x.my_cents > x.their_cents)::int,
           count(*) filter (where x.my_cents < x.their_cents)::int,
           count(*) filter (where x.my_cents = x.their_cents)::int,
           sum(x.my_cents)::bigint,
           sum(x.their_cents)::bigint,
           max(x.my_cents - x.their_cents) filter (where x.my_cents > x.their_cents),
           min(x.my_cents - x.their_cents) filter (where x.my_cents < x.their_cents),
           max(x.ended_at)
      from private.shared_guest_sessions(v_me, p_from, p_to, p_game_kind) x
      join public.group_guests gg on gg.id = x.guest_id
     group by x.guest_id, gg.display_name, x.currency
     order by count(*) desc, max(x.ended_at) desc, gg.display_name;
end;
$$;

-- Every session you and one guest both played in [from, to), oldest first, with both results.
create function public.guest_rivalry_sessions(
  p_guest uuid,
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
  if p_guest is null or not private.can_see_guest(v_me, p_guest) then
    raise exception 'invalid_user';
  end if;

  return query
    select x.session_id, x.title, x.started_at, x.ended_at, x.group_id, x.group_name, x.currency,
           x.my_cents, x.their_cents
      from private.shared_guest_sessions(v_me, p_from, p_to, p_game_kind) x
     where x.guest_id = p_guest
     order by x.ended_at, x.session_id;
end;
$$;

-- A guest's own finished sessions, newest first, with their result (games added together):
-- the guest page's list.
create function public.guest_sessions(p_guest uuid)
returns table (
  session_id uuid,
  title text,
  ended_at timestamptz,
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
  if p_guest is null or not private.can_see_guest(v_me, p_guest) then
    raise exception 'invalid_user';
  end if;

  return query
    select s.id,
           coalesce(nullif(trim(s.name), ''), gp.name, g.name),
           s.ended_at,
           coalesce(sum(r.result_cents), 0)::bigint
      from public.session_players sp
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
      left join public.game_presets gp on gp.id = s.preset_id
      left join public.session_results r on r.player_id = sp.id
     where sp.guest_id = p_guest
       and s.status = 'ended'
     group by s.id, s.name, gp.name, g.name, s.ended_at
     order by s.ended_at desc, s.id;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.guest_rivals(timestamptz, timestamptz, text)',
    'public.guest_rivalry_sessions(uuid, timestamptz, timestamptz, text)',
    'public.guest_sessions(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
