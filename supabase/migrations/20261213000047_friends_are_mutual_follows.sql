-- Friends are now people who follow each other (Lucas, 2026-12-18).
--   * There are no friend requests any more. You follow someone (a request, if their profile
--     is private); when they follow you back, you're friends.
--   * `friendships` stays, so everything that asks private.are_friends (profiles, the feed,
--     sharing presets and chip stacks) keeps working. A trigger on `follows` keeps it in step:
--     a pair has a friendship exactly when both of them actively follow the other.
--   * Existing friends become mutual follows; open friend requests become follows (pending
--     when the other profile is private).
--   * The old friend RPCs still work for older app builds, but now act on follows.
--   * New: my_people (everyone you follow or who follows you, for the Players tab) and
--     suggested_people (people in your groups you don't follow yet).

-- 1. Keep friendships in step with follows ------------------------------------------

create function private.sync_friendship(p_a uuid, p_b uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.follows where follower_id = p_a and followee_id = p_b and status = 'active')
     and exists (select 1 from public.follows where follower_id = p_b and followee_id = p_a and status = 'active') then
    insert into public.friendships (user_a, user_b) values (least(p_a, p_b), greatest(p_a, p_b))
    on conflict do nothing;
  else
    delete from public.friendships where user_a = least(p_a, p_b) and user_b = greatest(p_a, p_b);
  end if;
end;
$$;

create function private.follows_sync_friendship()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    perform private.sync_friendship(new.follower_id, new.followee_id);
  end if;
  if tg_op in ('DELETE', 'UPDATE') then
    perform private.sync_friendship(old.follower_id, old.followee_id);
  end if;
  return null;
end;
$$;

create trigger follows_sync_friendship
  after insert or update or delete on public.follows
  for each row execute function private.follows_sync_friendship();

revoke all on function private.sync_friendship(uuid, uuid) from public, anon, authenticated;
revoke all on function private.follows_sync_friendship() from public, anon, authenticated;

-- 2. Move what's there today over ----------------------------------------------------

-- Friends follow each other.
insert into public.follows (follower_id, followee_id, status)
select f.user_a, f.user_b, 'active' from public.friendships f
union all
select f.user_b, f.user_a, 'active' from public.friendships f
on conflict (follower_id, followee_id) do update set status = 'active';

-- An open friend request becomes a follow (a request, if their profile is private).
insert into public.follows (follower_id, followee_id, status)
select r.from_id, r.to_id, case when p.visibility = 'public' then 'active' else 'pending' end
  from public.friend_requests r
  join public.profiles p on p.id = r.to_id
on conflict (follower_id, followee_id) do nothing;

delete from public.friend_requests;

-- 3. The old friend RPCs, now on follows (for app builds from before this change) ---------

-- 'friends' when they already follow you (so following back makes you friends), else 'requested'.
create or replace function public.send_friend_request(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.follow_user(p_user);
  return case when private.are_friends((select auth.uid()), p_user) then 'friends' else 'requested' end;
end;
$$;

-- Accepting approves their follow request and follows them back; declining turns it down.
create or replace function public.respond_friend_request(p_from uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.respond_follow_request(p_from, p_accept);
  if p_accept then
    perform public.follow_user(p_from);
  end if;
end;
$$;

create or replace function public.cancel_friend_request(p_to uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select public.unfollow_user(p_to);
$$;

-- Unfriending is unfollowing: they still follow you until they unfollow or you remove them.
create or replace function public.remove_friend(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select public.unfollow_user(p_user);
$$;

-- 4. The profile header: no friend requests ------------------------------------------

create or replace function public.profile_view(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_profile public.profiles;
begin
  select * into v_profile from public.profiles where id = p_user and deleted_at is null;
  if not found or private.blocked_between(v_me, p_user) then
    raise exception 'invalid_user';
  end if;
  return jsonb_build_object(
    'id', v_profile.id,
    'username', v_profile.username,
    'displayName', v_profile.display_name,
    'avatarUrl', v_profile.avatar_url,
    'bio', v_profile.bio,
    'visibility', v_profile.visibility,
    'isMe', v_me = p_user,
    'access', private.profile_access(v_me, p_user),
    'isFriend', private.are_friends(v_me, p_user),
    'friendRequest', null,
    'following', (select status from public.follows where follower_id = v_me and followee_id = p_user),
    'followsMe', exists (select 1 from public.follows where follower_id = p_user and followee_id = v_me and status = 'active'),
    'friendsCount', (select count(*) from public.friendships where p_user in (user_a, user_b)),
    'followersCount', (select count(*) from public.follows where followee_id = p_user and status = 'active'),
    'followingCount', (select count(*) from public.follows where follower_id = p_user and status = 'active')
  );
end;
$$;

-- 5. The Players tab ---------------------------------------------------------------

-- Everyone you follow (or asked to) and everyone who follows you (or asked to), by name.
-- i_follow / follows_me: 'active', 'pending' or null.
create function public.my_people()
returns table (
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  i_follow text,
  follows_me text
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_user() as id),
  other as (
    select f.followee_id as uid from public.follows f, me where f.follower_id = me.id
    union
    select f.follower_id from public.follows f, me where f.followee_id = me.id
  )
  select p.id, p.username::text, p.display_name, p.avatar_url,
         (select f.status from public.follows f where f.follower_id = me.id and f.followee_id = p.id),
         (select f.status from public.follows f where f.follower_id = p.id and f.followee_id = me.id)
    from other o
    join public.profiles p on p.id = o.uid and p.deleted_at is null
    cross join me
   where not private.blocked_between(me.id, p.id)
   order by lower(p.display_name), p.username;
$$;

-- People in your groups you don't follow yet, most sessions played with you first.
create function public.suggested_people(p_limit integer default 10)
returns table (
  user_id uuid,
  username text,
  display_name text,
  avatar_url text,
  group_name text,
  sessions_together integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select private.require_user() as id),
  candidates as (
    select distinct on (gm.user_id) gm.user_id as uid, g.name as group_name
      from public.group_members mine
      join me on mine.user_id = me.id
      join public.groups g on g.id = mine.group_id and not g.is_personal
      join public.group_members gm on gm.group_id = g.id and gm.user_id <> me.id
     order by gm.user_id, g.created_at
  )
  select p.id, p.username::text, p.display_name, p.avatar_url, c.group_name,
         (select count(distinct s.id)::int
            from public.session_players a
            join public.session_players b on b.session_id = a.session_id and b.user_id = p.id
            join public.sessions s on s.id = a.session_id and s.status = 'ended'
           where a.user_id = me.id)
    from candidates c
    join public.profiles p on p.id = c.uid and p.deleted_at is null
    cross join me
   where not exists (select 1 from public.follows f where f.follower_id = me.id and f.followee_id = p.id)
     and not private.blocked_between(me.id, p.id)
   order by 6 desc, lower(p.display_name)
   limit greatest(1, least(coalesce(p_limit, 10), 50));
$$;

revoke all on function public.my_people() from public, anon;
grant execute on function public.my_people() to authenticated;
revoke all on function public.suggested_people(integer) from public, anon;
grant execute on function public.suggested_people(integer) to authenticated;
