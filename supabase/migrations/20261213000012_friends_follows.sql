-- Friends and follows, moved into v1 (Lucas, 2026-12-13).
--   * Friends are two-way: one person sends a request, the other accepts.
--   * Follows are one-way. Following a public profile is instant; following a private
--     profile needs the owner's approval.
--   * Profiles start private; the owner can switch to public.
-- What each kind of viewer can see on a profile is in ..._profiles.sql.

create table public.friend_requests (
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id),
  check (from_id <> to_id)
);

-- Stored once per pair, smallest id first, so "are A and B friends?" is one lookup.
create table public.friendships (
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index friendships_user_b_idx on public.friendships (user_b);

create table public.follows (
  follower_id uuid not null references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  status text not null check (status in ('pending', 'active')),
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index follows_followee_idx on public.follows (followee_id);

alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.follows enable row level security;

-- You see relationships you're part of. Counts for other people come from profile_view().
create policy "see your own friend requests" on public.friend_requests
  for select to authenticated using ((select auth.uid()) in (from_id, to_id));
create policy "see your own friendships" on public.friendships
  for select to authenticated using ((select auth.uid()) in (user_a, user_b));
create policy "see your own follows" on public.follows
  for select to authenticated using ((select auth.uid()) in (follower_id, followee_id));

create function private.are_friends(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.friendships where user_a = least(p_a, p_b) and user_b = greatest(p_a, p_b));
$$;

-- A profile you're allowed to interact with: exists, not deleted, not you, no block either way.
create function private.other_user(p_user uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if p_user is null or p_user = v_me
     or not exists (select 1 from public.profiles where id = p_user and deleted_at is null)
     or private.blocked_between(v_me, p_user) then
    raise exception 'invalid_user';
  end if;
  return v_me;
end;
$$;

-- Friends ------------------------------------------------------------------

-- Returns 'requested', or 'friends' (if they had already asked you, this accepts it).
create function public.send_friend_request(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.other_user(p_user);
begin
  if private.are_friends(v_me, p_user) then
    return 'friends';
  end if;
  if exists (select 1 from public.friend_requests where from_id = p_user and to_id = v_me) then
    delete from public.friend_requests where from_id = p_user and to_id = v_me;
    insert into public.friendships (user_a, user_b) values (least(v_me, p_user), greatest(v_me, p_user));
    return 'friends';
  end if;
  insert into public.friend_requests (from_id, to_id) values (v_me, p_user) on conflict do nothing;
  return 'requested';
end;
$$;

create function public.respond_friend_request(p_from uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  delete from public.friend_requests where from_id = p_from and to_id = v_me;
  if not found then
    raise exception 'no_request';
  end if;
  if p_accept then
    insert into public.friendships (user_a, user_b) values (least(v_me, p_from), greatest(v_me, p_from))
    on conflict do nothing;
  end if;
end;
$$;

create function public.cancel_friend_request(p_to uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.friend_requests where from_id = (select auth.uid()) and to_id = p_to;
$$;

create function public.remove_friend(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.friendships
   where user_a = least((select auth.uid()), p_user) and user_b = greatest((select auth.uid()), p_user);
$$;

-- Follows ------------------------------------------------------------------

-- Returns 'active' (public profile) or 'pending' (private: waits for approval).
create function public.follow_user(p_user uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.other_user(p_user);
  v_status text;
begin
  select case when visibility = 'public' then 'active' else 'pending' end into v_status
    from public.profiles where id = p_user;
  insert into public.follows (follower_id, followee_id, status) values (v_me, p_user, v_status)
  on conflict (follower_id, followee_id) do nothing;
  select status into v_status from public.follows where follower_id = v_me and followee_id = p_user;
  return v_status;
end;
$$;

-- Stops following (or withdraws a pending request).
create function public.unfollow_user(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.follows where follower_id = (select auth.uid()) and followee_id = p_user;
$$;

create function public.respond_follow_request(p_follower uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if p_accept then
    update public.follows set status = 'active'
     where follower_id = p_follower and followee_id = v_me and status = 'pending';
  else
    delete from public.follows where follower_id = p_follower and followee_id = v_me and status = 'pending';
  end if;
  if not found then
    raise exception 'no_request';
  end if;
end;
$$;

create function public.remove_follower(p_follower uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.follows where follower_id = p_follower and followee_id = (select auth.uid());
$$;

-- Public or private profile. Going public approves everyone waiting (like Instagram).
create function public.set_profile_visibility(p_visibility text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if p_visibility not in ('private', 'public') then
    raise exception 'invalid_setting';
  end if;
  update public.profiles set visibility = p_visibility where id = v_me;
  if p_visibility = 'public' then
    update public.follows set status = 'active' where followee_id = v_me and status = 'pending';
  end if;
end;
$$;

-- Finding people ---------------------------------------------------------------

-- Usernames starting with the text typed (ignoring case and a leading @). Hides blocks.
create function public.search_users(p_query text)
returns table (id uuid, username text, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (
    -- Usernames are only letters, digits and _, so anything else (like % or @) is dropped.
    select lower(regexp_replace(coalesce(p_query, ''), '[^A-Za-z0-9_]', '', 'g')) as text
  )
  select p.id, p.username::text, p.display_name
    from public.profiles p, q
   where length(q.text) >= 1
     and left(lower(p.username::text), length(q.text)) = q.text
     and p.deleted_at is null
     and p.id <> (select auth.uid())
     and not private.blocked_between((select auth.uid()), p.id)
   order by length(p.username::text), p.username::text
   limit 20;
$$;

-- Blocking now also ends friendships, requests and follows in both directions.
create or replace function public.block_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if p_user is null or p_user = v_me or not exists (select 1 from public.profiles where id = p_user) then
    raise exception 'invalid_user';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (v_me, p_user) on conflict do nothing;
  delete from public.friendships where user_a = least(v_me, p_user) and user_b = greatest(v_me, p_user);
  delete from public.friend_requests where (from_id, to_id) in ((v_me, p_user), (p_user, v_me));
  delete from public.follows where (follower_id, followee_id) in ((v_me, p_user), (p_user, v_me));
end;
$$;

revoke all on function private.are_friends(uuid, uuid) from public;
revoke all on function private.other_user(uuid) from public;
grant execute on function private.are_friends(uuid, uuid) to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.send_friend_request(uuid)', 'public.respond_friend_request(uuid, boolean)',
    'public.cancel_friend_request(uuid)', 'public.remove_friend(uuid)',
    'public.follow_user(uuid)', 'public.unfollow_user(uuid)',
    'public.respond_follow_request(uuid, boolean)', 'public.remove_follower(uuid)',
    'public.set_profile_visibility(text)', 'public.search_users(text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
