-- Feed posts get social: a title on your own post, likes and comments.
--
--  1. session_players.post_title and set_my_post_title: the name you give your own post
--     when you cash out (or later), up to 80 characters. Blank goes back to the session's name.
--  2. post_likes and post_comments. A post is named by its feed key,
--     '<group|person>:<session id>:<user id or empty>': a group post (the whole session) and
--     each player's own post are separate posts with their own likes and comments.
--     Rows are only reached through the functions below; RLS has no policies, so direct
--     reads return nothing.
--  3. toggle_post_like, post_comments, add_post_comment, delete_post_comment.
--  4. feed_player gains each player's title and picture; feed() gains the group's picture
--     and each post's like and comment counts; other_players tags the people you can name.

-- 1. Post titles ----------------------------------------------------------------------

alter table public.session_players add column post_title text;

create function public.set_my_post_title(p_session uuid, p_title text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  if not exists (select 1 from public.session_players where session_id = p_session and user_id = auth.uid()) then
    raise exception 'not_allowed';
  end if;
  update public.session_players set post_title = private.clean_text(p_title, 80)
   where session_id = p_session and user_id = auth.uid();
end;
$$;

-- 2. Likes and comments -----------------------------------------------------------------

create table public.post_likes (
  session_id uuid not null references public.sessions (id) on delete cascade,
  -- The player whose own post this is; null for the group's post of the whole session.
  post_user uuid,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique nulls not distinct (session_id, post_user, user_id)
);
create index post_likes_post_idx on public.post_likes (session_id, post_user);
alter table public.post_likes enable row level security;

create table public.post_comments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  post_user uuid,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index post_comments_post_idx on public.post_comments (session_id, post_user, created_at);
alter table public.post_comments enable row level security;

-- Readable like every table (..._table_grants.sql), but with no policies no rows come back.
grant select on public.post_likes, public.post_comments to authenticated;

-- A feed key, split up and checked: the post's session and player, if the viewer can see
-- that post. Raises not_allowed otherwise, so a made-up key never reveals anything.
create function private.post_from_key(p_key text, p_viewer uuid, out session_id uuid, out post_user uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_group uuid;
begin
  if p_key is null or p_key !~ '^(group|person):[0-9a-f-]{36}:([0-9a-f-]{36})?$' then
    raise exception 'not_allowed';
  end if;
  v_kind := split_part(p_key, ':', 1);
  session_id := split_part(p_key, ':', 2)::uuid;
  post_user := nullif(split_part(p_key, ':', 3), '')::uuid;
  select s.group_id into v_group from public.sessions s where s.id = session_id and s.status = 'ended';
  if v_group is null then
    raise exception 'not_allowed';
  end if;
  if v_kind = 'group' then
    if post_user is not null or not private.can_see_group_posts(v_group, p_viewer) then
      raise exception 'not_allowed';
    end if;
  elsif post_user is null
        or not private.can_see_player_post(session_id, post_user, p_viewer)
        or private.blocked_between(p_viewer, post_user) then
    raise exception 'not_allowed';
  end if;
end;
$$;

-- Comments the viewer can see on one post: everyone's but people blocked either way.
create function private.post_comment_rows(p_session uuid, p_post_user uuid, p_viewer uuid)
returns setof public.post_comments
language sql
stable
security definer
set search_path = ''
as $$
  select c.* from public.post_comments c
   where c.session_id = p_session and c.post_user is not distinct from p_post_user
     and not private.blocked_between(p_viewer, c.user_id);
$$;

-- 3. The functions the app calls ------------------------------------------------------

-- Likes the post, or takes your like back. Returns { liked, likes }.
create function public.toggle_post_like(p_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_post record;
  v_liked boolean;
begin
  select * into v_post from private.post_from_key(p_key, v_me);
  delete from public.post_likes
   where session_id = v_post.session_id and post_user is not distinct from v_post.post_user and user_id = v_me;
  v_liked := not found;
  if v_liked then
    insert into public.post_likes (session_id, post_user, user_id) values (v_post.session_id, v_post.post_user, v_me);
  end if;
  return jsonb_build_object(
    'liked', v_liked,
    'likes', (select count(*) from public.post_likes
               where session_id = v_post.session_id and post_user is not distinct from v_post.post_user)
  );
end;
$$;

-- One comment as the app sees it.
create function private.comment_json(p_comment public.post_comments, p_viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_comment.id,
    'userId', p_comment.user_id,
    'name', pr.display_name,
    'username', pr.username::text,
    'avatar', pr.avatar_url,
    'body', p_comment.body,
    'createdAt', p_comment.created_at,
    -- You can delete your own comments, comments on your own post, and on a group's post
    -- if you run the group.
    'canDelete', coalesce(p_comment.user_id = p_viewer
                 or p_comment.post_user = p_viewer
                 or (p_comment.post_user is null and exists (
                       select 1 from public.sessions s join public.group_members gm on gm.group_id = s.group_id
                        where s.id = p_comment.session_id and gm.user_id = p_viewer and gm.role in ('owner', 'admin'))), false)
  )
    from public.profiles pr where pr.id = p_comment.user_id;
$$;

-- A post's comments, oldest first.
create function public.post_comments(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_post record;
begin
  select * into v_post from private.post_from_key(p_key, v_me);
  return coalesce((
    select jsonb_agg(private.comment_json(c, v_me) order by c.created_at, c.id)
      from private.post_comment_rows(v_post.session_id, v_post.post_user, v_me) c
  ), '[]'::jsonb);
end;
$$;

-- Adds your comment (1 to 500 characters) and returns it.
create function public.add_post_comment(p_key text, p_body text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_post record;
  v_body text := private.clean_text(p_body, 500);
  v_row public.post_comments;
begin
  select * into v_post from private.post_from_key(p_key, v_me);
  if v_body is null then
    raise exception 'empty_comment';
  end if;
  insert into public.post_comments (session_id, post_user, user_id, body)
  values (v_post.session_id, v_post.post_user, v_me, v_body)
  returning * into v_row;
  return private.comment_json(v_row, v_me);
end;
$$;

create function public.delete_post_comment(p_comment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_row public.post_comments;
begin
  select * into v_row from public.post_comments where id = p_comment;
  if not found or not coalesce((private.comment_json(v_row, v_me) ->> 'canDelete')::boolean, false) then
    raise exception 'not_allowed';
  end if;
  delete from public.post_comments where id = p_comment;
end;
$$;

-- 4. The feed ---------------------------------------------------------------------------

-- One player's part of a post, now with their post's title and their picture.
create or replace function private.feed_player(p_player public.session_players)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_results jsonb;
  v_details jsonb := '{}'::jsonb;
  v_kind text;
  v_detail jsonb;
begin
  select coalesce(jsonb_object_agg(game_kind, result_cents), '{}'::jsonb) into v_results
    from public.session_results where player_id = p_player.id;
  for v_kind in select key from jsonb_object_keys(v_results) as key loop
    if to_regprocedure(format('private.profile_detail_%s(uuid)', v_kind)) is not null then
      execute format('select private.profile_detail_%s($1)', v_kind) into v_detail using p_player.id;
      v_details := v_details || jsonb_build_object(v_kind, v_detail);
    end if;
  end loop;
  return jsonb_build_object(
    'userId', p_player.user_id,
    'name', p_player.display_name,
    'username', (select username::text from public.profiles where id = p_player.user_id),
    'avatar', (select avatar_url from public.profiles where id = p_player.user_id),
    'title', p_player.post_title,
    'results', v_results,
    'details', v_details,
    'log', p_player.log,
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path) order by ph.created_at)
                          from public.session_photos ph
                         where ph.session_id = p_player.session_id and ph.user_id = p_player.user_id), '[]'::jsonb)
  );
end;
$$;

-- The same feed as before (..._layout_overhaul.sql), plus groupAvatar, likes, liked and comments.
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

-- Everyone else at the table on a player's post (..._everything_public.sql), now tagged:
-- the people you can see by name come with their id, username and picture.
create or replace function private.other_players(p_session uuid, p_user uuid, p_viewer uuid)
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
      -- Named players are tagged on the post: their profile opens from their name.
      'userId', case when v_named and not private.blocked_between(p_viewer, v_player.user_id) then v_player.user_id end,
      'username', case when v_named then v_line ->> 'username' end,
      'avatar', case when v_named then v_line ->> 'avatar' end,
      'results', v_line -> 'results',
      'details', v_line -> 'details'
    ));
  end loop;
  return v_out;
end;
$$;

revoke all on function private.post_from_key(text, uuid) from public, anon;
revoke all on function private.post_comment_rows(uuid, uuid, uuid) from public, anon;
revoke all on function private.comment_json(public.post_comments, uuid) from public, anon;
revoke all on function private.feed_player(public.session_players) from public, anon;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.set_my_post_title(uuid, text)',
    'public.toggle_post_like(text)',
    'public.post_comments(text)',
    'public.add_post_comment(text, text)',
    'public.delete_post_comment(uuid)',
    'public.feed(timestamptz, int, text, uuid, jsonb)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
