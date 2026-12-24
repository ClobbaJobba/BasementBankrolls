-- People suggestions and people search (Lucas, 2026-12-24).
--   * people_you_may_know: friends of your friends first (with up to two friends in common by
--     name), then people from your groups. Private profiles can be suggested; following them
--     sends a request, as always.
--   * find_people: search by username or name, closest connections first, with your follow
--     status so the app can show Follow, Following or Requested in the row.
--   * hide_suggestion: ✕ on a suggestion hides that person (or group) from your suggestions
--     for good. Group suggestions use the same table.
--   * profiles.suggest_me: anyone can turn off being suggested (Settings). Search still finds
--     them by name; blocked people never show up anywhere.

-- 1. The setting and the hidden suggestions ---------------------------------------------

alter table public.profiles add column suggest_me boolean not null default true;

create table public.hidden_suggestions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('person', 'group')),
  target_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, target_id)
);

alter table public.hidden_suggestions enable row level security;
create policy "see your own hidden suggestions" on public.hidden_suggestions
  for select to authenticated using ((select auth.uid()) = user_id);
grant select on public.hidden_suggestions to authenticated;

create function public.hide_suggestion(p_kind text, p_target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if p_kind not in ('person', 'group') or p_target is null then
    raise exception 'invalid_suggestion' using errcode = '22023';
  end if;
  insert into public.hidden_suggestions (user_id, kind, target_id)
  values (v_me, p_kind, p_target)
  on conflict do nothing;
end;
$$;

create function public.set_suggest_me(p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  update public.profiles set suggest_me = coalesce(p_on, true) where id = v_me;
end;
$$;

-- 2. People you may know -------------------------------------------------------------------

-- Your friends' friends you don't follow yet, most friends in common first, then people from
-- your groups (most sessions played together first). Skips anyone hidden, blocked, deleted, or
-- who turned off being suggested.
create function public.people_you_may_know(p_limit integer default 12)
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
  my_friends as (
    select case when f.user_a = me.id then f.user_b else f.user_a end as uid
      from public.friendships f, me
     where me.id in (f.user_a, f.user_b)
  ),
  friends_of_friends as (
    select case when f.user_a = mf.uid then f.user_b else f.user_a end as uid, mf.uid as via
      from my_friends mf
      join public.friendships f on mf.uid in (f.user_a, f.user_b)
  ),
  mutuals as (
    select fof.uid,
           count(distinct fof.via)::int as n,
           (array_agg(p.display_name order by lower(p.display_name)))[1:2] as names
      from friends_of_friends fof
      join public.profiles p on p.id = fof.via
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
  candidates as (
    select uid from mutuals union select uid from group_mates
  ),
  ranked as (
    select p.id, p.username::text as username, p.display_name, p.avatar_url,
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
  select r.id, r.username, r.display_name, r.avatar_url, r.mutual_count, r.mutual_names,
         r.group_name, r.sessions_together
    from ranked r
   order by r.mutual_count desc, r.sessions_together desc, lower(r.display_name), r.username
   limit greatest(1, least(coalesce(p_limit, 12), 50));
$$;

-- 3. Finding people --------------------------------------------------------------------------

-- Matches the start of a username or any part of a display name. Friends first, then people
-- you follow, then most friends in common.
create function public.find_people(p_query text)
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
  my_friends as (
    select case when f.user_a = me.id then f.user_b else f.user_a end as uid
      from public.friendships f, me
     where me.id in (f.user_a, f.user_b)
  ),
  hits as (
    select p.*
      from public.profiles p, q, me
     where length(q.name) >= 1
       and p.deleted_at is null
       and p.id <> me.id
       and (
         (length(q.handle) >= 1 and left(lower(p.username::text), length(q.handle)) = q.handle)
         or strpos(lower(p.display_name), q.name) > 0
       )
       and not private.blocked_between(me.id, p.id)
  )
  select h.id, h.username::text, h.display_name, h.avatar_url,
         (select count(*)::int
            from my_friends mf
            join public.friendships f on mf.uid in (f.user_a, f.user_b)
           where h.id in (f.user_a, f.user_b) and mf.uid <> h.id) as mutual_count,
         (select f.status from public.follows f where f.follower_id = me.id and f.followee_id = h.id),
         exists (select 1 from public.follows f where f.follower_id = h.id and f.followee_id = me.id and f.status = 'active')
    from hits h, me
   order by exists (select 1 from my_friends mf where mf.uid = h.id) desc,
            exists (select 1 from public.follows f where f.follower_id = me.id and f.followee_id = h.id) desc,
            5 desc,
            length(h.username::text), h.username::text
   limit 30;
$$;

revoke all on function public.hide_suggestion(text, uuid) from public, anon;
grant execute on function public.hide_suggestion(text, uuid) to authenticated;
revoke all on function public.set_suggest_me(boolean) from public, anon;
grant execute on function public.set_suggest_me(boolean) to authenticated;
revoke all on function public.people_you_may_know(integer) from public, anon;
grant execute on function public.people_you_may_know(integer) to authenticated;
revoke all on function public.find_people(text) from public, anon;
grant execute on function public.find_people(text) to authenticated;
