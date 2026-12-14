-- The layout overhaul (Lucas, 2026-12-14). Everything the new screens need from the database:
--  1. Profile pictures: a public 'avatars' bucket and set_avatar.
--  2. Seen posts: feed_seen remembers which posts you've scrolled past, and mark_feed_seen
--     records them. Each feed post now carries its 'key' and whether you've 'seen' it.
--  3. The feed gains an 'all' view (group posts and person posts mixed, without showing the
--     same session twice) and filters for the Logs tab: game types, personal logs or groups,
--     a date range and key words in the name or note.
--  4. my_results: each of your results with what you put in (the stake), for Stats and
--     Account totals. Each game says what its stake is with private.stake_<game>.
--  5. The bankroll graphs can show one game type.

-- 1. Profile pictures --------------------------------------------------------------

-- Public, so a picture shows anywhere a name does without signing links. Files live at
-- <user id>/<file name>, and only you can add or remove files in your folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

create policy "upload your own avatar" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text);
create policy "see avatars" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars');
create policy "remove your own avatar" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and split_part(name, '/', 1) = (select auth.uid())::text);

-- Sets your profile picture to a file you uploaded (its path in 'avatars'), or clears it
-- with null. profiles.avatar_url holds that path.
create function public.set_avatar(p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if p_path is not null and (
       split_part(p_path, '/', 1) <> v_me::text
       or not exists (select 1 from storage.objects where bucket_id = 'avatars' and name = p_path)) then
    raise exception 'invalid_photo';
  end if;
  update public.profiles set avatar_url = p_path where id = v_me;
end;
$$;

-- 2. Seen posts ------------------------------------------------------------------

create table public.feed_seen (
  user_id uuid not null references public.profiles (id) on delete cascade,
  post_key text not null,  -- '<kind>:<session id>:<user id or empty>', as the feed gives it
  seen_at timestamptz not null default now(),
  primary key (user_id, post_key)
);
comment on table public.feed_seen is 'Feed posts someone has scrolled past, so the Feed can show what is new.';
alter table public.feed_seen enable row level security;
create policy "see what you've seen" on public.feed_seen
  for select to authenticated using (user_id = (select auth.uid()));
grant select on public.feed_seen to authenticated;

create function public.mark_feed_seen(p_keys text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if cardinality(p_keys) > 200 then
    raise exception 'too_many_posts';
  end if;
  insert into public.feed_seen (user_id, post_key)
  select v_me, k from unnest(p_keys) k where k ~ '^(group|person):[0-9a-f-]{36}:([0-9a-f-]{36})?$'
  on conflict do nothing;
end;
$$;

-- 3. The feed --------------------------------------------------------------------

drop function public.feed(timestamptz, int, text, uuid);

-- p_filters (all optional), used by the Logs tab:
--   gameKinds: ["poker_cash", ...]  only sessions of these game types
--   personal: true                   personal logs ...
--   groupIds: ["<uuid>", ...]        ... and/or sessions in these groups (neither: everything)
--   from, to: ISO times             sessions that started in [from, to)
--   query: "words"                  the session's name or the note contains this
create function public.feed(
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
    select c.*, s.name, s.started_at, s.group_id, g.name as group_name, g.currency, g.is_personal, gp.name as preset_name,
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

-- 4. Your results with stakes ------------------------------------------------------

-- What a player put in, per game. Poker: their buy-ins.
create function private.stake_poker_cash(p_player uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(amount_cents), 0)::bigint from public.buy_ins where player_id = p_player;
$$;

-- Flips: the price, for everyone in it.
create function private.stake_flips(p_player uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select f.price_cents
                     from public.session_players sp
                     join public.flip_logs f on f.session_id = sp.session_id
                    where sp.id = p_player), 0)::bigint;
$$;

-- One row per finished session and game type you played, ending in [p_from, p_to).
create function public.my_results(p_from timestamptz default null, p_to timestamptz default null)
returns table (
  session_id uuid,
  group_id uuid,
  group_name text,
  is_personal boolean,
  currency char(3),
  game_kind text,
  started_at timestamptz,
  ended_at timestamptz,
  result_cents bigint,
  stake_cents bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_row record;
  v_stake bigint;
begin
  for v_row in
    select s.id as sid, g.id as gid, g.name as gname, g.is_personal as personal, g.currency as cur,
           r.game_kind as kind, s.started_at as st, s.ended_at as en, r.result_cents as res, sp.id as player
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
     where sp.user_id = v_me
       and s.status = 'ended'
       and (p_from is null or s.ended_at >= p_from)
       and (p_to is null or s.ended_at < p_to)
     order by s.ended_at, s.id
  loop
    v_stake := 0;
    if to_regprocedure(format('private.stake_%s(uuid)', v_row.kind)) is not null then
      execute format('select private.stake_%s($1)', v_row.kind) into v_stake using v_row.player;
    end if;
    session_id := v_row.sid; group_id := v_row.gid; group_name := v_row.gname; is_personal := v_row.personal;
    currency := v_row.cur; game_kind := v_row.kind; started_at := v_row.st; ended_at := v_row.en;
    result_cents := v_row.res; stake_cents := coalesce(v_stake, 0);
    return next;
  end loop;
end;
$$;

-- 5. Graphs for one game type -------------------------------------------------------

drop function public.bankroll_series(uuid[], timestamptz, timestamptz);
drop function public.group_bankroll_series(uuid, timestamptz, timestamptz);

create function public.bankroll_series(
  p_friends uuid[] default '{}',
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_game_kind text default null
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
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.user_id, p.display_name, s.id, s.ended_at, g.id, g.name, g.currency, g.is_personal
     order by s.ended_at, s.id;
end;
$$;

create function public.group_bankroll_series(
  p_group uuid,
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_game_kind text default null
)
returns table (
  person_key text,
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
begin
  if not private.is_group_member(p_group) then
    raise exception 'not_member';
  end if;

  return query
    select coalesce(sp.user_id::text, 'deleted:' || sp.display_name),
           sp.user_id,
           coalesce(pr.display_name, sp.display_name),
           coalesce(sp.user_id = v_me, false),
           s.id, s.ended_at, g.id, g.name, g.currency, g.is_personal,
           sum(r.result_cents)::bigint
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
      left join public.profiles pr on pr.id = sp.user_id and pr.deleted_at is null
     where s.group_id = p_group
       and s.status = 'ended'
       and (p_from is null or s.ended_at >= p_from)
       and (p_to is null or s.ended_at < p_to)
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.user_id, sp.display_name, pr.display_name, s.id, s.ended_at, g.id, g.name, g.currency, g.is_personal
     order by s.ended_at, s.id;
end;
$$;

-- Grants ---------------------------------------------------------------------------

revoke all on function private.stake_poker_cash(uuid) from public;
revoke all on function private.stake_flips(uuid) from public;
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.set_avatar(text)',
    'public.mark_feed_seen(text[])',
    'public.feed(timestamptz, int, text, uuid, jsonb)',
    'public.my_results(timestamptz, timestamptz)',
    'public.bankroll_series(uuid[], timestamptz, timestamptz, text)',
    'public.group_bankroll_series(uuid, timestamptz, timestamptz, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
