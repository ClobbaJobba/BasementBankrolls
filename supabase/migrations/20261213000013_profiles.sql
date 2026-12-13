-- Profiles: who can see what (Lucas, 2026-12-13; table in the Social Network note).
--
-- Access to someone's profile:
--   'full'     you, or a friend. Totals, and every session they played. In those sessions
--              you see your own friends (and everyone, if you're in that group); anyone
--              else is "Unknown Player 1, 2...".
--   'follower' their profile is public, or they approved your follow. Totals and sessions
--              they haven't hidden, showing only their own buy-in, chip stack and result.
--   'none'     a private profile you don't follow: name and counts only.
-- Hidden sessions ("hide from my profile") disappear for followers, from both the list and
-- the totals. Friends and group members still see them.

-- Poker's part of a player's profile line: their buy-ins and chip stack.
-- (Each game can provide private.profile_detail_<kind>(player_id uuid) returns jsonb.)
create function private.profile_detail_poker_cash(p_player uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'buyInCents', coalesce((select sum(amount_cents) from public.buy_ins where player_id = p_player), 0),
    'cashOutCents', (select cash_out_cents from public.session_players where id = p_player)
  );
$$;

create function private.profile_access(p_viewer uuid, p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_viewer = p_user or private.are_friends(p_viewer, p_user) then 'full'
    when private.blocked_between(p_viewer, p_user) then 'none'
    when exists (select 1 from public.profiles where id = p_user and visibility = 'public')
      or exists (select 1 from public.follows where follower_id = p_viewer and followee_id = p_user and status = 'active')
      then 'follower'
    else 'none'
  end;
$$;

-- The header of a profile screen: who they are, how you're connected, and what you can see.
create function public.profile_view(p_user uuid)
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

-- Their results per currency and game, across all groups (ended sessions only).
create function public.profile_totals(p_user uuid)
returns table (currency char(3), game_kind text, result_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with a as (select private.profile_access((select auth.uid()), p_user) as level)
  select g.currency, r.game_kind, sum(r.result_cents)::bigint
    from a, public.session_results r
    join public.session_players sp on sp.id = r.player_id
    join public.sessions s on s.id = sp.session_id
    join public.groups g on g.id = s.group_id
   where sp.user_id = p_user
     and s.status = 'ended'
     and (a.level = 'full' or (a.level = 'follower' and not sp.hidden_from_profile))
   group by g.currency, r.game_kind;
$$;

-- Their sessions, newest first, with everything the viewer may not see taken out.
create function public.profile_sessions(p_user uuid, p_limit int default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_level text := private.profile_access(v_me, p_user);
  v_out jsonb := '[]'::jsonb;
  v_row record;
  v_player record;
  v_member boolean;
  v_others jsonb;
  v_unknown int;
  v_results jsonb;
  v_details jsonb;
  v_kind text;
  v_detail jsonb;
begin
  if v_level = 'none' then
    return v_out;
  end if;
  for v_row in
    select s.id, s.group_id, s.started_at, s.ended_at, g.name as group_name, g.currency, sp.id as player_id,
           sp.display_name, sp.hidden_from_profile
      from public.session_players sp
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
     where sp.user_id = p_user and s.status = 'ended'
       and (v_level = 'full' or not sp.hidden_from_profile)
     order by s.started_at desc
     limit greatest(1, least(coalesce(p_limit, 50), 200))
  loop
    v_member := private.is_group_member(v_row.group_id);

    -- The profile owner's own line: results per game, plus each game's details.
    select coalesce(jsonb_object_agg(game_kind, result_cents), '{}'::jsonb) into v_results
      from public.session_results where player_id = v_row.player_id;
    v_details := '{}'::jsonb;
    for v_kind in select key from jsonb_object_keys(v_results) as key loop
      if to_regprocedure(format('private.profile_detail_%s(uuid)', v_kind)) is not null then
        execute format('select private.profile_detail_%s($1)', v_kind) into v_detail using v_row.player_id;
        v_details := v_details || jsonb_build_object(v_kind, v_detail);
      end if;
    end loop;

    -- Everyone else at the table (friends and group members only).
    v_others := '[]'::jsonb;
    v_unknown := 0;
    if v_level = 'full' then
      for v_player in
        select sp.id, sp.user_id, sp.display_name,
               coalesce((select jsonb_object_agg(r.game_kind, r.result_cents) from public.session_results r where r.player_id = sp.id), '{}'::jsonb) as results
          from public.session_players sp
         where sp.session_id = v_row.id and sp.id <> v_row.player_id
         order by sp.created_at
      loop
        if v_member or v_player.user_id = v_me or (v_player.user_id is not null and private.are_friends(v_me, v_player.user_id)) then
          v_others := v_others || jsonb_build_array(jsonb_build_object('name', v_player.display_name, 'results', v_player.results));
        else
          v_unknown := v_unknown + 1;
          v_others := v_others || jsonb_build_array(jsonb_build_object('name', 'Unknown Player ' || v_unknown, 'results', v_player.results));
        end if;
      end loop;
    end if;

    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'sessionId', case when v_member then v_row.id end,
      'groupName', case when v_member then v_row.group_name end,
      'currency', v_row.currency,
      'startedAt', v_row.started_at,
      'endedAt', v_row.ended_at,
      'hidden', case when v_me = p_user then v_row.hidden_from_profile end,
      'results', v_results,
      'details', v_details,
      'others', v_others,
      'playerCount', (select count(*) from public.session_players where session_id = v_row.id)
    ));
  end loop;
  return v_out;
end;
$$;

-- Hide (or show again) one of your sessions on your profile.
create function public.set_hidden_from_profile(p_session uuid, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.session_players set hidden_from_profile = coalesce(p_hidden, false)
   where session_id = p_session and user_id = private.require_user();
  if not found then
    raise exception 'not_allowed';
  end if;
end;
$$;

revoke all on function private.profile_detail_poker_cash(uuid) from public;
revoke all on function private.profile_access(uuid, uuid) from public;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.profile_view(uuid)', 'public.profile_totals(uuid)', 'public.profile_sessions(uuid, int)',
    'public.set_hidden_from_profile(uuid, boolean)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
