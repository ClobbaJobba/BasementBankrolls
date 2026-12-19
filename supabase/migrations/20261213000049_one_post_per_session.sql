-- One post per session (Lucas, 2026-12-19): when a group session ends, the feed gets one
-- post, the group's, with everyone at the table tagged on it. Players no longer get their
-- own post for a group session, so a big home game doesn't flood the feed with one post per
-- player plus the group's.
--
--  1. private.session_post_players: the group post's players for one viewer. Group members
--     see everyone (as before). Anyone else sees by name only themselves, their friends, the
--     people they follow and the profile they're looking at, when that person's game is
--     theirs to see; everyone else at the table is "Unknown Player N" with only their
--     numbers (the same rule person posts used for "others").
--  2. private.can_see_session_post: you can see a group session's post if you follow the
--     group as a member (as before), or you can see any one player's game in it (a friend,
--     someone you follow, a public profile).
--  3. feed(): a group session is always one 'group' post. In the Friends view it shows when
--     any of your people played; on a profile and on Logs it shows for every player in it.
--     Personal logs (one person's games outside groups) keep their 'person' post.
--  4. post_from_key: 'group' keys follow can_see_session_post; 'person' keys are only for
--     personal logs now.
--  5. Old person posts on group sessions: their likes and comments move onto the group's
--     post, and if you'd scrolled past one, the group's post counts as seen.

-- 1. The group post's players ------------------------------------------------------------

create function private.session_post_players(p_session uuid, p_viewer uuid, p_subject uuid default null)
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
    select * from public.session_players where session_id = p_session order by created_at
  loop
    v_line := private.feed_player(v_player);
    if not v_member then
      v_named := coalesce(v_player.user_id is not null
                 and not private.blocked_between(p_viewer, v_player.user_id)
                 and (v_player.user_id = p_viewer
                      or v_player.user_id is not distinct from p_subject
                      or private.are_friends(p_viewer, v_player.user_id)
                      or exists (select 1 from public.follows f
                                  where f.follower_id = p_viewer and f.followee_id = v_player.user_id
                                    and f.status = 'active'))
                 and private.can_see_player_post(p_session, v_player.user_id, p_viewer), false);
      if not v_named then
        v_unknown := v_unknown + 1;
        v_line := jsonb_build_object(
          'userId', null,
          'name', 'Unknown Player ' || v_unknown,
          'username', null,
          'avatar', null,
          'title', null,
          'results', v_line -> 'results',
          'details', v_line -> 'details',
          'log', null,
          'photos', '[]'::jsonb
        );
      end if;
    end if;
    v_out := v_out || jsonb_build_array(v_line);
  end loop;
  return v_out;
end;
$$;

-- 2. Who can see a group session's post --------------------------------------------------

create function private.can_see_session_post(p_session uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sessions s
     where s.id = p_session and s.status = 'ended'
       and (private.can_see_group_posts(s.group_id, p_viewer)
            or exists (select 1 from public.session_players sp
                        where sp.session_id = s.id and sp.user_id is not null
                          and private.can_see_player_post(s.id, sp.user_id, p_viewer)
                          and not private.blocked_between(p_viewer, sp.user_id)))
  );
$$;

-- 3. The feed ----------------------------------------------------------------------------

create or replace function public.feed(
  p_before timestamptz default null,
  p_limit int default 20,
  p_view text default 'sessions',
  p_user uuid default null,
  p_filters jsonb default null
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
  v_kinds text[] := array(select jsonb_array_elements_text(coalesce(p_filters -> 'gameKinds', '[]')));
  v_groups uuid[] := array(select jsonb_array_elements_text(coalesce(p_filters -> 'groupIds', '[]'))::uuid);
  v_personal boolean := coalesce((p_filters ->> 'personal')::boolean, false);
  v_from timestamptz := (p_filters ->> 'from')::timestamptz;
  v_to timestamptz := (p_filters ->> 'to')::timestamptz;
  v_query text := nullif(btrim(p_filters ->> 'query'), '');
  v_like text;
  v_key text;
begin
  if p_view not in ('sessions', 'people', 'all') then
    raise exception 'invalid_view';
  end if;
  if v_query is not null then
    v_like := '%' || replace(replace(replace(left(v_query, 100), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  for v_item in
    with my_people as (
      select v_me as user_id
      union
      select case when user_a = v_me then user_b else user_a end
        from public.friendships where v_me in (user_a, user_b)
      union
      select followee_id from public.follows where follower_id = v_me and status = 'active'
      union
      -- Someone's own profile or Logs: them too (can_see_player_post checks access).
      select p_user where p_user is not null
    ),
    -- Group sessions with a post for you: your groups' (Sessions, All), and any one that
    -- one of your people played (Friends, All), or that this profile's person played.
    group_sessions as (
      select s.id
        from public.sessions s
       where p_view in ('sessions', 'all')
         and p_user is null
         and private.can_see_group_posts(s.group_id, v_me)
      union
      select sp.session_id
        from my_people mp
        join public.session_players sp on sp.user_id = mp.user_id
        join public.sessions s on s.id = sp.session_id
        join public.groups g on g.id = s.group_id
       where p_view in ('people', 'all')
         and not g.is_personal
         and (p_user is null or sp.user_id = p_user)
         and private.can_see_player_post(s.id, sp.user_id, v_me)
         and not private.blocked_between(v_me, sp.user_id)
    ),
    candidates as (
      select 'group'::text as kind, s.id as session_id, null::uuid as user_id, s.ended_at,
             case when p_user is null then s.ended_at else s.created_at end as sort_at
        from group_sessions gs
        join public.sessions s on s.id = gs.id
       where s.status = 'ended'
         and (p_before is null or (case when p_user is null then s.ended_at else s.created_at end) < p_before)
      union all
      -- Personal logs keep their player's own post.
      select 'person', s.id, sp.user_id, s.ended_at,
             case when p_user is null then s.ended_at else s.created_at end
        from my_people mp
        join public.session_players sp on sp.user_id = mp.user_id
        join public.sessions s on s.id = sp.session_id
        join public.groups g on g.id = s.group_id
       where g.is_personal
         and (p_view = 'people' or (p_view = 'all' and p_user is null))
         and (p_user is null or sp.user_id = p_user)
         and s.status = 'ended'
         and (p_before is null or (case when p_user is null then s.ended_at else s.created_at end) < p_before)
         and private.can_see_player_post(s.id, sp.user_id, v_me)
         and not private.blocked_between(v_me, sp.user_id)
         -- In 'all', your own personal logs already show as the group's post.
         and not (p_view = 'all' and private.can_see_group_posts(s.group_id, v_me))
    )
    select c.*, s.name, s.started_at, s.group_id, g.name as group_name, g.avatar_url as group_avatar, g.currency, g.is_personal, gp.name as preset_name,
           exists (select 1 from public.group_members gm where gm.group_id = s.group_id and gm.user_id = v_me) as i_am_member
      from candidates c
      join public.sessions s on s.id = c.session_id
      join public.groups g on g.id = s.group_id
      left join public.game_presets gp on gp.id = s.preset_id
     where (cardinality(v_kinds) = 0 or s.game_kind = any (v_kinds))
       and ((not v_personal and cardinality(v_groups) = 0)
            or (v_personal and g.is_personal)
            or s.group_id = any (v_groups))
       and (v_from is null or s.started_at >= v_from)
       and (v_to is null or s.started_at < v_to)
       and (v_like is null
            or coalesce(s.name, '') ilike v_like
            or exists (select 1 from public.session_players x
                        where x.session_id = c.session_id
                          and (c.kind = 'group' or x.user_id = c.user_id)
                          and coalesce(x.log, '') ilike v_like))
     order by c.sort_at desc, c.session_id, c.user_id
     limit v_limit
  loop
    if v_item.kind = 'group' then
      v_players := private.session_post_players(v_item.session_id, v_me, p_user);
    else
      v_players := '[]'::jsonb;
      for v_player in
        select * from public.session_players
         where session_id = v_item.session_id and user_id = v_item.user_id
         order by created_at
      loop
        v_players := v_players || jsonb_build_array(private.feed_player(v_player));
      end loop;
    end if;
    v_key := v_item.kind || ':' || v_item.session_id || ':' || coalesce(v_item.user_id::text, '');
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'key', v_key,
      'seen', exists (select 1 from public.feed_seen where user_id = v_me and post_key = v_key),
      'kind', v_item.kind,
      'sessionId', case when v_item.i_am_member then v_item.session_id end,
      'groupId', case when v_item.i_am_member and not v_item.is_personal then v_item.group_id end,
      'name', v_item.name,
      'fallbackName', coalesce(v_item.preset_name, v_item.group_name),
      'groupName', case when not v_item.is_personal then v_item.group_name end,
      'isPersonal', v_item.is_personal,
      'others', case when v_item.kind = 'person'
                     then private.other_players(v_item.session_id, v_item.user_id, v_me) else '[]'::jsonb end,
      'groupAvatar', case when not v_item.is_personal then v_item.group_avatar end,
      'likes', (select count(*) from public.post_likes l
                 where l.session_id = v_item.session_id and l.post_user is not distinct from v_item.user_id),
      'liked', exists (select 1 from public.post_likes l
                        where l.session_id = v_item.session_id and l.post_user is not distinct from v_item.user_id
                          and l.user_id = v_me),
      'comments', (select count(*) from private.post_comment_rows(v_item.session_id, v_item.user_id, v_me)),
      'currency', v_item.currency,
      'startedAt', v_item.started_at,
      'endedAt', v_item.ended_at,
      'sortAt', v_item.sort_at,
      'playerCount', (select count(*) from public.session_players where session_id = v_item.session_id),
      'players', v_players
    ));
  end loop;
  return v_out;
end;
$$;

-- 4. Likes and comments follow the new posts --------------------------------------------

create or replace function private.post_from_key(p_key text, p_viewer uuid, out session_id uuid, out post_user uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_group uuid;
  v_personal boolean;
begin
  if p_key is null or p_key !~ '^(group|person):[0-9a-f-]{36}:([0-9a-f-]{36})?$' then
    raise exception 'not_allowed';
  end if;
  v_kind := split_part(p_key, ':', 1);
  session_id := split_part(p_key, ':', 2)::uuid;
  post_user := nullif(split_part(p_key, ':', 3), '')::uuid;
  select s.group_id, g.is_personal into v_group, v_personal
    from public.sessions s join public.groups g on g.id = s.group_id
   where s.id = session_id and s.status = 'ended';
  if v_group is null then
    raise exception 'not_allowed';
  end if;
  if v_kind = 'group' then
    if post_user is not null or not private.can_see_session_post(session_id, p_viewer) then
      raise exception 'not_allowed';
    end if;
  elsif not v_personal
        or post_user is null
        or not private.can_see_player_post(session_id, post_user, p_viewer)
        or private.blocked_between(p_viewer, post_user) then
    raise exception 'not_allowed';
  end if;
end;
$$;

-- 5. Old person posts on group sessions fold into the group's post ----------------------

insert into public.post_likes (session_id, post_user, user_id, created_at)
select l.session_id, null, l.user_id, min(l.created_at)
  from public.post_likes l
  join public.sessions s on s.id = l.session_id
  join public.groups g on g.id = s.group_id
 where l.post_user is not null and not g.is_personal
 group by l.session_id, l.user_id
on conflict do nothing;

delete from public.post_likes l
 using public.sessions s, public.groups g
 where s.id = l.session_id and g.id = s.group_id
   and l.post_user is not null and not g.is_personal;

update public.post_comments c
   set post_user = null
  from public.sessions s, public.groups g
 where s.id = c.session_id and g.id = s.group_id
   and c.post_user is not null and not g.is_personal;

insert into public.feed_seen (user_id, post_key, seen_at)
select f.user_id, 'group:' || s.id || ':', min(f.seen_at)
  from public.feed_seen f
  join public.sessions s on f.post_key like 'person:' || s.id || ':%'
  join public.groups g on g.id = s.group_id
 where f.post_key like 'person:%' and not g.is_personal
 group by f.user_id, s.id
on conflict do nothing;

revoke all on function private.session_post_players(uuid, uuid, uuid) from public, anon;
revoke all on function private.can_see_session_post(uuid, uuid) from public, anon;
revoke all on function private.post_from_key(text, uuid) from public, anon;
revoke all on function public.feed(timestamptz, int, text, uuid, jsonb) from public, anon;
grant execute on function public.feed(timestamptz, int, text, uuid, jsonb) to authenticated;
