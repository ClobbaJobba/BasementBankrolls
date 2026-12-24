-- Group suggestions and the groups side of Find (Lucas, 2026-12-24).
--   * suggested_groups: public groups your friends play in first, then ones your friends follow,
--     then ones friends of your friends play in. Each says why, and comes with its latest night
--     (a title and a photo) for the feed's card. Never a group you're in, follow or hid.
--   * group_ties: the same reasons for any list of groups, for search results (search_groups
--     finds them), plus whether you're a member.
--   * Only public groups you're allowed to open (private.can_open_public_group) are suggested.
--     A friend who keeps a group off their profile (hidden_groups) never counts towards it, and
--     names follow private.shown_name.
--   * People: display names follow private.shown_name now, and find_people only matches the
--     part of a name you'd be shown.

-- 1. Why a group might interest you -----------------------------------------------------------

create function private.friends_of(p_user uuid)
returns table (uid uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select case when f.user_a = p_user then f.user_b else f.user_a end
    from public.friendships f
   where p_user in (f.user_a, f.user_b);
$$;

-- Your ties to one group: friends who play in it (and show it on their profile), friends who
-- follow it, and friends of friends who play in it (with the friend most of them know).
create function private.group_ties(p_group uuid, p_viewer uuid)
returns table (
  friends_playing int,
  playing_names text[],
  friends_following int,
  following_names text[],
  friends_of_friends int,
  via_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (select uid from private.friends_of(p_viewer)),
  players as (
    select m.user_id from public.group_members m
     where m.group_id = p_group
       and private.on_profile(p_group, m.user_id)
       and not private.blocked_between(p_viewer, m.user_id)
  ),
  fp as (
    select private.shown_name(p_viewer, p.user_id) as name
      from players p join mine on mine.uid = p.user_id
  ),
  ff as (
    select private.shown_name(p_viewer, f.user_id) as name
      from public.group_follows f join mine on mine.uid = f.user_id
     where f.group_id = p_group and not private.in_group(p_group, f.user_id)
  ),
  fof as (
    select p.user_id, mine.uid as via
      from players p
      join lateral private.friends_of(p.user_id) pf on true
      join mine on mine.uid = pf.uid
     where p.user_id <> p_viewer
       and not exists (select 1 from mine m2 where m2.uid = p.user_id)
  )
  select (select count(*)::int from fp),
         coalesce((select (array_agg(name order by lower(name)))[1:2] from fp), '{}'),
         (select count(*)::int from ff),
         coalesce((select (array_agg(name order by lower(name)))[1:2] from ff), '{}'),
         (select count(distinct user_id)::int from fof),
         (select private.shown_name(p_viewer, via) from fof group by via order by count(*) desc, via limit 1);
$$;

-- A group's latest night on its public page: its id, a title (a player's post title, else the
-- night's name) and its newest photo you're allowed to see.
create function private.latest_public_night(p_group uuid, p_viewer uuid)
returns table (session_id uuid, title text, photo_path text)
language sql
stable
security definer
set search_path = ''
as $$
  with night as (
    select s.id, s.name from public.sessions s join public.groups g on g.id = s.group_id
     where s.group_id = p_group and s.status = 'ended' and g.visibility = 'public' and s.started_at >= g.public_since
     order by s.ended_at desc nulls last, s.started_at desc
     limit 1
  )
  select n.id,
         coalesce((select sp.post_title from public.session_players sp
                    where sp.session_id = n.id and sp.post_title is not null
                    order by sp.created_at limit 1), n.name),
         (select ph.path from public.session_photos ph
           where ph.session_id = n.id and private.can_see_session_photo(n.id, ph.user_id, p_viewer)
           order by ph.created_at desc limit 1)
    from night n;
$$;

-- 2. Suggested groups ------------------------------------------------------------------------

create function public.suggested_groups(p_limit integer default 10)
returns table (
  id uuid,
  name text,
  avatar_url text,
  players int,
  followers int,
  friends_playing int,
  playing_names text[],
  friends_following int,
  following_names text[],
  friends_of_friends int,
  via_name text,
  latest_session_id uuid,
  latest_title text,
  latest_photo_path text
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_user() as id),
  candidates as (
    select g.id, g.name, g.avatar_url
      from public.groups g, me
     where g.visibility = 'public'
       and private.can_open_public_group(g.id, me.id)
       and not private.in_group(g.id, me.id)
       and not exists (select 1 from public.group_follows f where f.group_id = g.id and f.user_id = me.id)
       and not exists (select 1 from public.hidden_suggestions h where h.user_id = me.id and h.kind = 'group' and h.target_id = g.id)
  ),
  tied as (
    select c.*, t.*
      from candidates c, me, lateral private.group_ties(c.id, me.id) t
     where t.friends_playing > 0 or t.friends_following > 0 or t.friends_of_friends > 0
  )
  select t.id, t.name, t.avatar_url,
         (select count(*)::int from public.group_members m where m.group_id = t.id),
         (select count(*)::int from public.group_follows f where f.group_id = t.id and not private.in_group(t.id, f.user_id)),
         t.friends_playing, t.playing_names, t.friends_following, t.following_names, t.friends_of_friends, t.via_name,
         n.session_id, n.title, n.photo_path
    from tied t
    cross join me
    left join lateral private.latest_public_night(t.id, me.id) n on true
   order by case when t.friends_playing > 0 then 0 when t.friends_following > 0 then 1 else 2 end,
            t.friends_playing desc, t.friends_following desc, t.friends_of_friends desc, 5 desc, lower(t.name)
   limit greatest(1, least(coalesce(p_limit, 10), 30));
$$;

-- The same reasons for groups you found by search, and whether you're in them.
create function public.group_ties(p_groups uuid[])
returns table (
  group_id uuid,
  is_member boolean,
  friends_playing int,
  playing_names text[],
  friends_following int,
  following_names text[],
  friends_of_friends int,
  via_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_user() as id)
  select g.id, private.in_group(g.id, me.id), t.*
    from public.groups g
    cross join me
    cross join lateral private.group_ties(g.id, me.id) t
   where g.id = any ((coalesce(p_groups, '{}'::uuid[]))[1:50])
     and (private.in_group(g.id, me.id) or private.can_open_public_group(g.id, me.id));
$$;

-- 3. People: shown names -----------------------------------------------------------------------

create or replace function public.people_you_may_know(p_limit integer default 12)
returns table (
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  mutual_count integer,
  mutual_names text[],
  group_name text,
  sessions_together integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_user() as id),
  my_friends as (select uid from private.friends_of((select id from me))),
  friends_of_friends as (
    select pf.uid, mf.uid as via
      from my_friends mf, lateral private.friends_of(mf.uid) pf
  ),
  mutuals as (
    select fof.uid,
           count(distinct fof.via)::int as n,
           (array_agg(private.shown_name((select id from me), fof.via) order by lower(private.shown_name((select id from me), fof.via))))[1:2] as names
      from friends_of_friends fof
     group by fof.uid
  ),
  group_mates as (
    select distinct on (gm.user_id) gm.user_id as uid, g.name as group_name
      from public.group_members mine
      join me on mine.user_id = me.id
      join public.groups g on g.id = mine.group_id and not g.is_personal
      join public.group_members gm on gm.group_id = g.id and gm.user_id <> me.id
     order by gm.user_id, g.created_at
  ),
  candidates as (select uid from mutuals union select uid from group_mates),
  ranked as (
    select p.id, p.username::text as username, private.shown_name(me.id, p.id) as display_name, p.avatar_url,
           coalesce(m.n, 0) as mutual_count,
           coalesce(m.names, '{}'::text[]) as mutual_names,
           gmt.group_name,
           (select count(distinct a.session_id)::int
              from public.session_players a
              join public.session_players b on b.session_id = a.session_id and b.user_id = p.id
              join public.sessions s on s.id = a.session_id and s.status = 'ended'
             where a.user_id = me.id) as sessions_together
      from candidates c
      join public.profiles p on p.id = c.uid and p.deleted_at is null and p.suggest_me
      cross join me
      left join mutuals m on m.uid = p.id
      left join group_mates gmt on gmt.uid = p.id
     where p.id <> me.id
       and not exists (select 1 from public.follows f where f.follower_id = me.id and f.followee_id = p.id)
       and not exists (
         select 1 from public.hidden_suggestions h
          where h.user_id = me.id and h.kind = 'person' and h.target_id = p.id
       )
       and not private.blocked_between(me.id, p.id)
  )
  select r.id, r.username, r.display_name, r.avatar_url, r.mutual_count, r.mutual_names, r.group_name, r.sessions_together
    from ranked r
   order by r.mutual_count desc, r.sessions_together desc, lower(r.display_name), r.username
   limit greatest(1, least(coalesce(p_limit, 12), 50));
$$;

create or replace function public.find_people(p_query text)
returns table (
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  mutual_count integer,
  follow_status text,
  follows_you boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_user() as id),
  q as (
    select lower(regexp_replace(coalesce(p_query, ''), '[^A-Za-z0-9_]', '', 'g')) as handle,
           lower(btrim(coalesce(p_query, ''))) as name
  ),
  my_friends as (select uid from private.friends_of((select id from me))),
  hits as (
    select p.id, p.username, p.avatar_url, private.shown_name(me.id, p.id) as shown
      from public.profiles p, q, me
     where length(q.name) >= 1
       and p.deleted_at is null
       and p.id <> me.id
       and ((length(q.handle) >= 1 and left(lower(p.username::text), length(q.handle)) = q.handle)
            or strpos(lower(p.display_name), q.name) > 0)
       and not private.blocked_between(me.id, p.id)
  )
  select h.id, h.username::text, h.shown, h.avatar_url,
         (select count(*)::int
            from my_friends mf, lateral private.friends_of(mf.uid) pf
           where pf.uid = h.id) as mutual_count,
         (select f.status from public.follows f where f.follower_id = me.id and f.followee_id = h.id),
         exists (select 1 from public.follows f where f.follower_id = h.id and f.followee_id = me.id and f.status = 'active')
    from hits h, me, q
   where (length(q.handle) >= 1 and left(lower(h.username::text), length(q.handle)) = q.handle)
      or strpos(lower(h.shown), q.name) > 0
   order by exists (select 1 from my_friends mf where mf.uid = h.id) desc,
            exists (select 1 from public.follows f where f.follower_id = me.id and f.followee_id = h.id) desc,
            5 desc,
            length(h.username::text), h.username::text
   limit 30;
$$;

revoke all on function private.friends_of(uuid) from public, anon;
grant execute on function private.friends_of(uuid) to authenticated;
revoke all on function private.group_ties(uuid, uuid) from public, anon;
grant execute on function private.group_ties(uuid, uuid) to authenticated;
revoke all on function private.latest_public_night(uuid, uuid) from public, anon;
grant execute on function private.latest_public_night(uuid, uuid) to authenticated;
revoke all on function public.suggested_groups(integer) from public, anon;
grant execute on function public.suggested_groups(integer) to authenticated;
revoke all on function public.group_ties(uuid[]) from public, anon;
grant execute on function public.group_ties(uuid[]) to authenticated;
