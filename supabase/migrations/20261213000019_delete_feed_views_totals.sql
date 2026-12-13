-- UI notes round:
--   1. Sessions can be deleted by the person who made them or the group owner.
--   2. The feed has two views: "sessions" (whole-session summaries from your groups) and
--      "people" (each player's own post: you, friends and people you follow, in any
--      group). The Account tab uses the same posts filtered to one person.
--   3. Your bankroll totals can be limited to a time range.

-- 1. Deleting sessions --------------------------------------------------------------

-- Who made the session. owner_id moves when the session is handed over; this doesn't.
alter table public.sessions add column created_by uuid references public.profiles (id) on delete set null;
update public.sessions set created_by = owner_id where created_by is null;

create function private.set_session_creator()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.created_by := coalesce(new.created_by, new.owner_id);
  return new;
end;
$$;
revoke all on function private.set_session_creator() from public;
create trigger sessions_set_creator before insert on public.sessions
  for each row execute function private.set_session_creator();

-- Deletes a session and everything in it (players, buy-ins, flips, results, photo rows).
-- Returns the photo file paths so the app can remove the files too.
create function public.delete_session(p_session uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_session public.sessions;
  v_paths text[];
begin
  select * into v_session from public.sessions where id = p_session for update;
  if not found or not private.is_group_member(v_session.group_id) then
    raise exception 'not_allowed';
  end if;
  if v_session.created_by is distinct from v_me and private.my_group_role(v_session.group_id) is distinct from 'owner' then
    raise exception 'not_allowed';
  end if;
  select coalesce(array_agg(path), '{}') into v_paths from public.session_photos where session_id = p_session;
  delete from public.sessions where id = p_session;
  return v_paths;
end;
$$;
revoke all on function public.delete_session(uuid) from public, anon;
grant execute on function public.delete_session(uuid) to authenticated;

-- 2. Feed views ---------------------------------------------------------------------

drop function public.feed(timestamptz, int);

-- p_view 'sessions': one post per finished session in groups you follow.
-- p_view 'people': one post per player per finished session, for you, your friends and
--   people you follow, wherever you're allowed to see it. p_user narrows it to one person
--   (the Account tab uses this with your own id).
-- Newest first. Pass the last post's endedAt as p_before to get the next page.
create function public.feed(
  p_before timestamptz default null,
  p_limit int default 20,
  p_view text default 'sessions',
  p_user uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 50));
  v_out jsonb := '[]'::jsonb;
  v_item record;
  v_players jsonb;
  v_player public.session_players;
begin
  if p_view not in ('sessions', 'people') then
    raise exception 'invalid_view';
  end if;
  for v_item in
    with my_people as (
      select v_me as user_id
      union
      select case when user_a = v_me then user_b else user_a end
        from public.friendships where v_me in (user_a, user_b)
      union
      select followee_id from public.follows where follower_id = v_me and status = 'active'
    ),
    candidates as (
      select 'group'::text as kind, s.id as session_id, null::uuid as user_id, s.ended_at
        from public.sessions s
       where p_view = 'sessions'
         and s.status = 'ended'
         and (p_before is null or s.ended_at < p_before)
         and private.can_see_group_posts(s.group_id, v_me)
      union all
      select 'person', s.id, sp.user_id, s.ended_at
        from my_people mp
        join public.session_players sp on sp.user_id = mp.user_id
        join public.sessions s on s.id = sp.session_id
       where p_view = 'people'
         and (p_user is null or sp.user_id = p_user)
         and s.status = 'ended'
         and (p_before is null or s.ended_at < p_before)
         and private.can_see_player_post(s.id, sp.user_id, v_me)
         and not private.blocked_between(v_me, sp.user_id)
    )
    select c.*, s.name, s.started_at, s.group_id, g.name as group_name, g.currency, gp.name as preset_name,
           exists (select 1 from public.group_members gm where gm.group_id = s.group_id and gm.user_id = v_me) as i_am_member
      from candidates c
      join public.sessions s on s.id = c.session_id
      join public.groups g on g.id = s.group_id
      left join public.game_presets gp on gp.id = s.preset_id
     order by c.ended_at desc, c.session_id, c.user_id
     limit v_limit
  loop
    v_players := '[]'::jsonb;
    for v_player in
      select * from public.session_players
       where session_id = v_item.session_id and (v_item.kind = 'group' or user_id = v_item.user_id)
       order by created_at
    loop
      v_players := v_players || jsonb_build_array(private.feed_player(v_player));
    end loop;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'kind', v_item.kind,
      -- Group members can open the session from any post about it.
      'sessionId', case when v_item.i_am_member then v_item.session_id end,
      'name', v_item.name,
      'fallbackName', coalesce(v_item.preset_name, case when v_item.i_am_member then v_item.group_name else 'Home game' end),
      'groupName', case when v_item.i_am_member then v_item.group_name end,
      'currency', v_item.currency,
      'startedAt', v_item.started_at,
      'endedAt', v_item.ended_at,
      'playerCount', (select count(*) from public.session_players where session_id = v_item.session_id),
      'players', v_players
    ));
  end loop;
  return v_out;
end;
$$;
revoke all on function public.feed(timestamptz, int, text, uuid) from public, anon;
grant execute on function public.feed(timestamptz, int, text, uuid) to authenticated;

-- 3. Totals over a time range -------------------------------------------------------

drop function public.my_totals();

-- Your results per group and game for sessions that ended in [p_from, p_to). Nulls mean
-- no limit on that side.
create function public.my_totals(p_from timestamptz default null, p_to timestamptz default null)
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
     and (p_from is null or s.ended_at >= p_from)
     and (p_to is null or s.ended_at < p_to)
   group by g.id, g.name, g.currency, r.game_kind;
$$;
revoke all on function public.my_totals(timestamptz, timestamptz) from public, anon;
grant execute on function public.my_totals(timestamptz, timestamptz) to authenticated;
