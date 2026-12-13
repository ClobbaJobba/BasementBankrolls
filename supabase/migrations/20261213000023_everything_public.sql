-- Every session is public (Lucas, 2026-12-13): the "hide from followers" option is gone,
-- for group sessions and personal logs alike. Anyone who can see your profile (friends,
-- followers, or anyone if it's public) sees every session you played, with the group's
-- name, your buy-in and cash-out, and everyone else's numbers too. Other players are only
-- named for people in that group, the players themselves, and their friends; everyone
-- else sees them as "Unknown Player 1", "Unknown Player 2", ...

-- 1. Nothing is hidden any more.
drop function public.set_hidden_from_profile(uuid, boolean);
alter table public.session_players drop column hidden_from_profile cascade;

-- 2. Who can see a player's post: group members, or anyone with access to their profile.
create or replace function private.can_see_player_post(p_session uuid, p_user uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.session_players sp
      join public.sessions s on s.id = sp.session_id
     where sp.session_id = p_session and sp.user_id = p_user
       and (
         exists (select 1 from public.group_members where group_id = s.group_id and user_id = p_viewer)
         or private.profile_access(p_viewer, p_user) = 'full'
         or (private.profile_access(p_viewer, p_user) = 'follower' and s.status = 'ended')
       )
  );
$$;

-- 3. Everyone else at the table: their results and numbers, with names only for group
--    members, the viewer themselves, and the viewer's friends.
create function private.other_players(p_session uuid, p_user uuid, p_viewer uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member boolean := exists (
    select 1 from public.group_members gm join public.sessions s on s.group_id = gm.group_id
     where s.id = p_session and gm.user_id = p_viewer);
  v_out jsonb := '[]'::jsonb;
  v_unknown int := 0;
  v_player public.session_players;
  v_line jsonb;
  v_named boolean;
begin
  for v_player in
    select * from public.session_players
     where session_id = p_session and user_id is distinct from p_user
     order by created_at
  loop
    v_line := private.feed_player(v_player);
    v_named := v_member or v_player.user_id = p_viewer
               or (v_player.user_id is not null and private.are_friends(p_viewer, v_player.user_id));
    if not v_named then
      v_unknown := v_unknown + 1;
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'name', case when v_named then v_player.display_name else 'Unknown Player ' || v_unknown end,
      'results', v_line -> 'results',
      'details', v_line -> 'details'
    ));
  end loop;
  return v_out;
end;
$$;
revoke all on function private.other_players(uuid, uuid, uuid) from public;
grant execute on function private.other_players(uuid, uuid, uuid) to authenticated;

-- 4. Profile totals: friends and followers alike see every session.
create or replace function public.profile_totals(p_user uuid)
returns table (currency char(3), game_kind text, result_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with a as (select private.profile_access((select auth.uid()), p_user) as level)
  select g.currency, r.game_kind, sum(r.result_cents)::bigint
    from a, public.session_results r
    join public.session_players sp on sp.id = r.player_id
    join public.sessions s on s.id = sp.session_id
    join public.groups g on g.id = s.group_id
   where sp.user_id = p_user
     and s.status = 'ended'
     and a.level in ('full', 'follower')
   group by g.currency, r.game_kind;
$$;

-- 5. Profile sessions: every session, with the group's name and everyone's numbers.
drop function public.profile_sessions(uuid, int);
create function public.profile_sessions(p_user uuid, p_limit int default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_level text := private.profile_access(v_me, p_user);
  v_out jsonb := '[]'::jsonb;
  v_row record;
  v_mine jsonb;
begin
  if v_level = 'none' then
    return v_out;
  end if;
  for v_row in
    select s.id, s.group_id, s.name, s.started_at, s.ended_at, g.name as group_name, g.currency, g.is_personal
      from public.session_players sp
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
     where sp.user_id = p_user and s.status = 'ended'
     order by s.started_at desc
     limit greatest(1, least(coalesce(p_limit, 50), 200))
  loop
    v_mine := private.feed_player((select p from public.session_players p where p.session_id = v_row.id and p.user_id = p_user));
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'sessionId', case when private.is_group_member(v_row.group_id) then v_row.id end,
      'name', v_row.name,
      'groupName', case when not v_row.is_personal then v_row.group_name end,
      'isPersonal', v_row.is_personal,
      'currency', v_row.currency,
      'startedAt', v_row.started_at,
      'endedAt', v_row.ended_at,
      'results', v_mine -> 'results',
      'details', v_mine -> 'details',
      'others', private.other_players(v_row.id, p_user, v_me),
      'playerCount', (select count(*) from public.session_players where session_id = v_row.id)
    ));
  end loop;
  return v_out;
end;
$$;
revoke all on function public.profile_sessions(uuid, int) from public, anon;
grant execute on function public.profile_sessions(uuid, int) to authenticated;

-- 6. The feed: person posts show the group's name and everyone else's numbers.
create or replace function public.feed(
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
    select c.*, s.name, s.started_at, s.group_id, g.name as group_name, g.currency, g.is_personal, gp.name as preset_name,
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
      'fallbackName', coalesce(v_item.preset_name, v_item.group_name),
      -- Every session is public now: the group's name shows to anyone who can see the post.
      'groupName', case when not v_item.is_personal then v_item.group_name end,
      'isPersonal', v_item.is_personal,
      -- A person post also shows everyone else's numbers, named only for group members and friends.
      'others', case when v_item.kind = 'person'
                     then private.other_players(v_item.session_id, v_item.user_id, v_me) else '[]'::jsonb end,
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
