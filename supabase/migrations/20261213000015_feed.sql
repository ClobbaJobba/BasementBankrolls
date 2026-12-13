-- The Feed (Lucas, 2026-12-13). Ended sessions become posts automatically:
--   * Group posts: for groups you follow. Shows every player's result, log and photos.
--     In v1 every group is private, so you must also be a member; members follow their
--     groups automatically. When public groups arrive, private.can_see_group_posts is the
--     one rule to relax (anyone following a public group).
--   * Person posts: for friends and people you follow, from groups you're NOT in. Shows
--     that person's own numbers, log and photos, under the same rules as their profile.
-- Photos: up to 2 per player per session, stored privately in the session-photos bucket
-- at <session id>/<user id>/<file>. Who can view a photo is decided by the same rules.

-- Group follows ---------------------------------------------------------------

create table public.group_follows (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_follows_user_idx on public.group_follows (user_id);
alter table public.group_follows enable row level security;
create policy "see your own group follows" on public.group_follows
  for select to authenticated using (user_id = (select auth.uid()));

-- Joining a group follows it; leaving unfollows it.
create function private.sync_group_follow()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.group_follows (group_id, user_id) values (new.group_id, new.user_id) on conflict do nothing;
    return new;
  end if;
  delete from public.group_follows where group_id = old.group_id and user_id = old.user_id;
  return old;
end;
$$;
create trigger group_members_follow after insert or delete on public.group_members
  for each row execute function private.sync_group_follow();
insert into public.group_follows (group_id, user_id) select group_id, user_id from public.group_members on conflict do nothing;

-- The one rule public groups will change.
create function private.can_see_group_posts(p_group uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.group_follows where group_id = p_group and user_id = p_viewer)
     and exists (select 1 from public.group_members where group_id = p_group and user_id = p_viewer);
$$;

-- Can the viewer see this player's log and photos for this session?
create function private.can_see_player_post(p_session uuid, p_user uuid, p_viewer uuid)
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
         or (private.profile_access(p_viewer, p_user) = 'follower' and s.status = 'ended' and not sp.hidden_from_profile)
       )
  );
$$;

-- Photos ------------------------------------------------------------------------

create table public.session_photos (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  path text not null unique,
  created_at timestamptz not null default now()
);
create index session_photos_session_idx on public.session_photos (session_id);
alter table public.session_photos enable row level security;
create policy "see photos you're allowed to" on public.session_photos
  for select to authenticated using (private.can_see_player_post(session_id, user_id, (select auth.uid())));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('session-photos', 'session-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/heic'])
on conflict (id) do nothing;

-- Path parts: <session id>/<user id>/<file name>.
create function private.photo_session(p_path text) returns uuid language sql immutable set search_path = '' as $$
  select case when split_part(p_path, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(p_path, '/', 1)::uuid end;
$$;
create function private.photo_user(p_path text) returns uuid language sql immutable set search_path = '' as $$
  select case when split_part(p_path, '/', 2) ~ '^[0-9a-f-]{36}$' then split_part(p_path, '/', 2)::uuid end;
$$;

-- How many photo files you've uploaded for a session (bypasses storage's own row rules,
-- which would otherwise call themselves).
create function private.my_photo_file_count(p_session uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from storage.objects
   where bucket_id = 'session-photos'
     and private.photo_session(name) = p_session
     and private.photo_user(name) = (select auth.uid());
$$;
grant execute on function private.my_photo_file_count(uuid) to authenticated;

-- Upload only into your own folder for a session you played, at most 2 photos.
create policy "players upload their own session photos" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'session-photos'
    and private.photo_user(name) = (select auth.uid())
    and exists (select 1 from public.session_players
                 where session_id = private.photo_session(name) and user_id = (select auth.uid()))
    and private.my_photo_file_count(private.photo_session(name)) < 2
  );
create policy "view photos you're allowed to" on storage.objects
  for select to authenticated
  using (bucket_id = 'session-photos'
         and private.can_see_player_post(private.photo_session(name), private.photo_user(name), (select auth.uid())));
-- Delete your own, or any photo in a session you run (so the host can take things down).
create policy "owners and hosts delete session photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'session-photos'
         and (private.photo_user(name) = (select auth.uid())
              or exists (select 1 from public.sessions where id = private.photo_session(name) and owner_id = (select auth.uid()))));

-- Records an uploaded photo (the app calls this right after uploading the file).
create function public.add_session_photo(p_path text)
returns public.session_photos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_row public.session_photos;
begin
  if private.photo_user(p_path) is distinct from v_me
     or not exists (select 1 from public.session_players where session_id = private.photo_session(p_path) and user_id = v_me)
     or not exists (select 1 from storage.objects where bucket_id = 'session-photos' and name = p_path) then
    raise exception 'not_allowed';
  end if;
  if (select count(*) from public.session_photos where session_id = private.photo_session(p_path) and user_id = v_me) >= 2 then
    raise exception 'too_many_photos';
  end if;
  insert into public.session_photos (session_id, user_id, path) values (private.photo_session(p_path), v_me, p_path)
  returning * into v_row;
  return v_row;
end;
$$;

-- Forgets a photo (the app deletes the file first). Your own, or any in a session you run.
create function public.remove_session_photo(p_photo uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  delete from public.session_photos p
   where p.id = p_photo
     and (p.user_id = v_me or exists (select 1 from public.sessions s where s.id = p.session_id and s.owner_id = v_me));
  if not found then
    raise exception 'not_allowed';
  end if;
end;
$$;

-- The feed ------------------------------------------------------------------------

-- One player's part of a post: name, results, log, photos and game details.
create function private.feed_player(p_player public.session_players)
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
    'results', v_results,
    'details', v_details,
    'log', p_player.log,
    'photos', coalesce((select jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path) order by ph.created_at)
                          from public.session_photos ph
                         where ph.session_id = p_player.session_id and ph.user_id = p_player.user_id), '[]'::jsonb)
  );
end;
$$;

-- Newest first. Pass the last post's endedAt as p_before to get the next page.
create function public.feed(p_before timestamptz default null, p_limit int default 20)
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
  for v_item in
    with my_people as (
      select case when user_a = v_me then user_b else user_a end as user_id
        from public.friendships where v_me in (user_a, user_b)
      union
      select followee_id from public.follows where follower_id = v_me and status = 'active'
    ),
    candidates as (
      -- Group posts.
      select 'group'::text as kind, s.id as session_id, null::uuid as user_id, s.ended_at
        from public.sessions s
       where s.status = 'ended'
         and (p_before is null or s.ended_at < p_before)
         and private.can_see_group_posts(s.group_id, v_me)
      union all
      -- Person posts, from groups you're not in.
      select 'person', s.id, sp.user_id, s.ended_at
        from my_people mp
        join public.session_players sp on sp.user_id = mp.user_id
        join public.sessions s on s.id = sp.session_id
       where s.status = 'ended'
         and (p_before is null or s.ended_at < p_before)
         and not private.can_see_group_posts(s.group_id, v_me)
         and private.can_see_player_post(s.id, sp.user_id, v_me)
         and not private.blocked_between(v_me, sp.user_id)
    )
    select c.*, s.name, s.started_at, s.group_id, g.name as group_name, g.currency, gp.name as preset_name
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
      'sessionId', case when v_item.kind = 'group' then v_item.session_id end,
      'name', v_item.name,
      'fallbackName', coalesce(v_item.preset_name, case when v_item.kind = 'group' then v_item.group_name else 'Home game' end),
      'groupName', case when v_item.kind = 'group' then v_item.group_name end,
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

revoke all on function private.sync_group_follow() from public;
revoke all on function private.feed_player(public.session_players) from public;
grant execute on function private.can_see_group_posts(uuid, uuid) to authenticated;
grant execute on function private.can_see_player_post(uuid, uuid, uuid) to authenticated;
grant execute on function private.photo_session(text) to authenticated;
grant execute on function private.photo_user(text) to authenticated;
grant execute on function private.profile_access(uuid, uuid) to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array['public.add_session_photo(text)', 'public.remove_session_photo(uuid)', 'public.feed(timestamptz, int)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
