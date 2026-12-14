-- Logs in the order they were made (Lucas, 2026-12-14).
-- One person's posts (the Logs tab passes p_user) are now ordered by when the session or
-- log was created, newest first. Before, they went by when the game ended, so a personal
-- log without times (stored at midday on its date) could sit below an older log that had
-- times. The Feed's own lists still go by when each game ended. Every post now carries
-- 'sortAt', the value the list is ordered by, which the app passes back as p_before.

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
      select 'group'::text as kind, s.id as session_id, null::uuid as user_id, s.ended_at, s.ended_at as sort_at
        from public.sessions s
       where p_view = 'sessions'
         and s.status = 'ended'
         and (p_before is null or s.ended_at < p_before)
         and private.can_see_group_posts(s.group_id, v_me)
      union all
      select 'person', s.id, sp.user_id, s.ended_at,
             case when p_user is null then s.ended_at else s.created_at end
        from my_people mp
        join public.session_players sp on sp.user_id = mp.user_id
        join public.sessions s on s.id = sp.session_id
       where p_view = 'people'
         and (p_user is null or sp.user_id = p_user)
         and s.status = 'ended'
         and (p_before is null or (case when p_user is null then s.ended_at else s.created_at end) < p_before)
         and private.can_see_player_post(s.id, sp.user_id, v_me)
         and not private.blocked_between(v_me, sp.user_id)
    )
    select c.*, s.name, s.started_at, s.group_id, g.name as group_name, g.currency, g.is_personal, gp.name as preset_name,
           exists (select 1 from public.group_members gm where gm.group_id = s.group_id and gm.user_id = v_me) as i_am_member
      from candidates c
      join public.sessions s on s.id = c.session_id
      join public.groups g on g.id = s.group_id
      left join public.game_presets gp on gp.id = s.preset_id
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
      -- What the list is ordered by; the app passes the last one back as p_before.
      'sortAt', v_item.sort_at,
      'playerCount', (select count(*) from public.session_players where session_id = v_item.session_id),
      'players', v_players
    ));
  end loop;
  return v_out;
end;
$$;
