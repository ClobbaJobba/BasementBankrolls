-- Profile pages, reworked (Lucas, 2026-12-17):
--  1. Bios: a short line about yourself, set from the Account tab with set_bio and shown on
--     your profile to anyone who can open it (like your name and picture).
--  2. profile_view carries the bio.
--  3. profile_results: someone's results with stakes and rebuys (like my_results), one row per finished session and game,
--     so their profile's Stats view can show the same numbers as your own Stats tab. Same
--     rules as profile_totals: you and friends see everything; followers (or anyone, for a
--     public profile) see every finished session; a private profile you don't follow shows none.

-- 1. Bios --------------------------------------------------------------------------

alter table public.profiles
  add column bio text check (bio is null or char_length(bio) between 1 and 160);

-- Sets your bio. Blank clears it. Over 160 characters raises 'invalid_bio'.
create function public.set_bio(p_bio text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_bio text := nullif(trim(coalesce(p_bio, '')), '');
begin
  if v_bio is not null and char_length(v_bio) > 160 then
    raise exception 'invalid_bio';
  end if;
  update public.profiles set bio = v_bio where id = v_me;
  return v_bio;
end;
$$;

-- 2. The profile header, now with the bio -------------------------------------------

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
    'friendRequest', case
      when exists (select 1 from public.friend_requests where from_id = v_me and to_id = p_user) then 'sent'
      when exists (select 1 from public.friend_requests where from_id = p_user and to_id = v_me) then 'received'
    end,
    'following', (select status from public.follows where follower_id = v_me and followee_id = p_user),
    'followsMe', exists (select 1 from public.follows where follower_id = p_user and followee_id = v_me and status = 'active'),
    'friendsCount', (select count(*) from public.friendships where p_user in (user_a, user_b)),
    'followersCount', (select count(*) from public.follows where followee_id = p_user and status = 'active'),
    'followingCount', (select count(*) from public.follows where follower_id = p_user and status = 'active')
  );
end;
$$;

-- 3. Someone's results with stakes ---------------------------------------------------

create function public.profile_results(p_user uuid)
returns table (
  session_id uuid,
  is_personal boolean,
  currency char(3),
  game_kind text,
  started_at timestamptz,
  ended_at timestamptz,
  result_cents bigint,
  stake_cents bigint,
  rebuys int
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
  v_rebuys int;
begin
  if private.profile_access(v_me, p_user) not in ('full', 'follower') then
    return;
  end if;
  for v_row in
    select s.id as sid, g.is_personal as personal, g.currency as cur, r.game_kind as kind,
           s.started_at as st, s.ended_at as en, r.result_cents as res, sp.id as player
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
     where sp.user_id = p_user
       and s.status = 'ended'
     order by s.ended_at, s.id
  loop
    v_stake := 0;
    if to_regprocedure(format('private.stake_%s(uuid)', v_row.kind)) is not null then
      execute format('select private.stake_%s($1)', v_row.kind) into v_stake using v_row.player;
    end if;
    v_rebuys := 0;
    if to_regprocedure(format('private.rebuys_%s(uuid)', v_row.kind)) is not null then
      execute format('select private.rebuys_%s($1)', v_row.kind) into v_rebuys using v_row.player;
    end if;
    session_id := v_row.sid; is_personal := v_row.personal; currency := v_row.cur;
    game_kind := v_row.kind; started_at := v_row.st; ended_at := v_row.en;
    result_cents := v_row.res; stake_cents := coalesce(v_stake, 0); rebuys := coalesce(v_rebuys, 0);
    return next;
  end loop;
end;
$$;

-- Grants ---------------------------------------------------------------------------

revoke all on function public.set_bio(text) from public, anon;
grant execute on function public.set_bio(text) to authenticated;
revoke all on function public.profile_results(uuid) from public, anon;
grant execute on function public.profile_results(uuid) to authenticated;
