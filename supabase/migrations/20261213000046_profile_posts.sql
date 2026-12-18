-- Sessions on a profile look like the feed and Logs (Lucas, 2026-12-18): the profile's
-- Sessions view uses feed(p_view => 'people', p_user => them). Until now, person posts only
-- came from you, your friends and people you follow, so a public profile you don't follow
-- showed nothing there. Now, when p_user is set, that person is a candidate too;
-- private.can_see_player_post still decides what you may see (the profile rules).
-- Otherwise the same feed as ..._feed_group_link.sql.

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
    candidates as (
      select 'group'::text as kind, s.id as session_id, null::uuid as user_id, s.ended_at, s.ended_at as sort_at
        from public.sessions s
       where p_view in ('sessions', 'all')
         and p_user is null
         and s.status = 'ended'
         and (p_before is null or s.ended_at < p_before)
         and private.can_see_group_posts(s.group_id, v_me)
      union all
      select 'person', s.id, sp.user_id, s.ended_at,
             case when p_user is null then s.ended_at else s.created_at end
        from my_people mp
        join public.session_players sp on sp.user_id = mp.user_id
        join public.sessions s on s.id = sp.session_id
       where (p_view = 'people' or (p_view = 'all' and p_user is null))
         and (p_user is null or sp.user_id = p_user)
         and s.status = 'ended'
         and (p_before is null or (case when p_user is null then s.ended_at else s.created_at end) < p_before)
         and private.can_see_player_post(s.id, sp.user_id, v_me)
         and not private.blocked_between(v_me, sp.user_id)
         -- In 'all', a session from a group you follow already shows as the group's post.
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
    v_players := '[]'::jsonb;
    for v_player in
      select * from public.session_players
       where session_id = v_item.session_id and (v_item.kind = 'group' or user_id = v_item.user_id)
       order by created_at
    loop
      v_players := v_players || jsonb_build_array(private.feed_player(v_player));
    end loop;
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

revoke all on function public.feed(timestamptz, int, text, uuid, jsonb) from public, anon;
grant execute on function public.feed(timestamptz, int, text, uuid, jsonb) to authenticated;
