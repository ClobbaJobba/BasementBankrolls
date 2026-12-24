-- Public groups, seasons and who can see a group (Lucas, 2026-12-24).
--
-- A group is private (the default), public or discreet. The group sets the most that can be
-- shared, and each player can only share less.
--   * private: as before. Someone who can see a player's profile sees the nights they played.
--   * public: anyone can open the group's page and see its finished nights, comment once they
--     follow it, and ask to join (unless that's turned off). Only nights that start after it
--     went public. Live games, scheduled nights, addresses, the bank and debts stay inside.
--   * discreet: nothing outside the group. Not on profiles, not in the feed, not in the
--     totals other people see. Inside it, the owner picks what members see of each other
--     (member_view): everything, where everyone finished without the amounts, or just their
--     own numbers. The owner, admins and whoever runs a night always see all of it.
-- In a public group, a player whose stats you can't see (a private profile, or they keep this
-- group off their profile) shows by username with no numbers. A night adds up to zero, so
-- when just one player is hidden their result could be worked out: then outsiders see only the
-- top three. Members of a public or private group always see everything.
--
-- Seasons are named stretches of dates in a group. A night belongs to the season it started in.

-- 1. Tables --------------------------------------------------------------------------------------

update public.groups set visibility = 'private' where visibility <> 'private';
alter table public.groups
  -- 'private' and 'public' were always allowed, but until now nothing used 'public'.
  drop constraint groups_visibility_check,
  add constraint groups_visibility_check check (visibility in ('private', 'public', 'discreet')),
  add column public_since timestamptz,
  add column ask_to_join boolean not null default true,
  add column member_view text not null default 'full' check (member_view in ('full', 'ranks', 'own')),
  add constraint groups_member_view_discreet check (member_view = 'full' or visibility = 'discreet'),
  add constraint groups_public_since check (visibility <> 'public' or public_since is not null),
  add constraint groups_personal_private check (not is_personal or visibility = 'private');
comment on column public.groups.public_since is 'When it last went public: only nights that started after this are on its page.';
comment on column public.groups.ask_to_join is 'Whether people can ask to join from the group''s public page. The invite code always works.';

comment on column public.groups.member_view is 'What members of a discreet group see of each other: everything, places without amounts, or only their own numbers.';

-- When a member last saw that the group is public, so everyone is told once each time it changes.
alter table public.group_members add column public_seen_at timestamptz;

-- Groups a player keeps off their profile. Kept after they leave, so old nights stay hidden.
create table public.hidden_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, group_id)
);
create index hidden_groups_group_idx on public.hidden_groups (group_id);

create table public.seasons (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  starts_on date not null,
  -- The last day, included.
  ends_on date not null,
  -- Whose midnight the days turn over at: the phone it was made on.
  time_zone text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index seasons_group_idx on public.seasons (group_id, starts_on);

create table public.comment_likes (
  id uuid primary key default gen_random_uuid(),
  comment_id uuid not null references public.post_comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (comment_id, user_id)
);
create index comment_likes_user_idx on public.comment_likes (user_id);

alter table public.hidden_groups enable row level security;
alter table public.seasons enable row level security;
alter table public.comment_likes enable row level security;
create policy "see the groups you hide" on public.hidden_groups
  for select to authenticated using (user_id = (select auth.uid()));
create policy "members can read their group's seasons" on public.seasons
  for select to authenticated using (private.is_group_member(group_id));
-- comment_likes has no policy: post_comments counts them.
revoke all on public.hidden_groups, public.seasons, public.comment_likes from anon, authenticated;
grant select on public.hidden_groups, public.seasons, public.comment_likes to authenticated;
grant all on public.hidden_groups, public.seasons, public.comment_likes to service_role;

-- 2. The rules -----------------------------------------------------------------------------------

create function private.in_group(p_group uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.group_members where group_id = p_group and user_id = p_user);
$$;

-- Whether someone outside a public group may open its page: not blocked by (or blocking) its
-- owner, and not stopped from joining.
create function private.can_open_public_group(p_group uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.groups g
     where g.id = p_group and g.visibility = 'public'
       and not coalesce(private.blocked_between(p_viewer, g.owner_id), false)
       and not exists (select 1 from public.group_bans b where b.group_id = g.id and b.user_id = p_viewer)
  );
$$;

-- A finished night on a public group's page.
create function private.is_public_night(p_session uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sessions s join public.groups g on g.id = s.group_id
     where s.id = p_session and s.status = 'ended'
       and g.visibility = 'public' and s.started_at >= g.public_since
       and private.can_open_public_group(g.id, p_viewer)
  );
$$;

-- What to call someone: their display name (often a real one) if you can see their profile or
-- share a group, otherwise their username.
create function private.shown_name(p_viewer uuid, p_user uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when private.profile_access(p_viewer, p_user) <> 'none'
             or exists (select 1 from public.group_members a join public.group_members b on b.group_id = a.group_id
                         where a.user_id = p_viewer and b.user_id = p_user)
           then p.display_name else p.username::text end
    from public.profiles p where p.id = p_user;
$$;

-- Whether nights from this group count on a player's profile, for anyone but themselves.
create function private.on_profile(p_group uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.groups where id = p_group and visibility <> 'discreet')
     and not exists (select 1 from public.hidden_groups where group_id = p_group and user_id = p_user);
$$;

-- What someone sees of the others' numbers in a group: 'full', 'ranks' (where everyone
-- finished, no amounts) or 'own'. Only a discreet group can be less than full.
create function private.member_view(p_group uuid, p_viewer uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when g.member_view = 'full'
                or exists (select 1 from public.group_members m
                            where m.group_id = g.id and m.user_id = p_viewer and m.role in ('owner', 'admin'))
              then 'full' else g.member_view end
    from public.groups g where g.id = p_group;
$$;

-- The same for one night: whoever ran it (or co-hosted, or logged it) sees all of it.
create function private.night_view(p_session uuid, p_viewer uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case when coalesce(s.owner_id, s.created_by) = p_viewer
                or exists (select 1 from public.session_cohosts c where c.session_id = s.id and c.user_id = p_viewer)
              then 'full' else private.member_view(s.group_id, p_viewer) end
    from public.sessions s where s.id = p_session;
$$;

-- Whether a member sees everyone's numbers from a night. The rules on the tables use it.
create function private.sees_numbers(p_session uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.sessions s
                  where s.id = p_session and private.in_group(s.group_id, p_viewer)
                    and private.night_view(s.id, p_viewer) = 'full');
$$;

-- Everyone's place in a finished night, ties sharing one.
create function private.night_places(p_session uuid)
returns table (player_id uuid, place bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select sp.id, rank() over (order by coalesce(sum(r.result_cents), 0) desc)
    from public.session_players sp
    join public.sessions s on s.id = sp.session_id and s.status = 'ended'
    left join public.session_results r on r.player_id = sp.id
   where sp.session_id = p_session
   group by sp.id;
$$;

-- One player's part of a night, with what p_view leaves out taken away.
create function private.inside_line(p_line jsonb, p_player public.session_players, p_viewer uuid, p_view text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select p_line
         || case when p_view = 'full' or coalesce(p_player.user_id = p_viewer, false) then '{}'::jsonb
                 else jsonb_build_object('results', '{}'::jsonb, 'details', '{}'::jsonb, 'statsHidden', 'inside') end
         || case when p_view = 'ranks'
                 then jsonb_build_object('place', (select n.place from private.night_places(p_player.session_id) n where n.player_id = p_player.id))
                 else '{}'::jsonb end;
$$;

-- Everything about a night's numbers, for whoever may see them all; otherwise just your own.
drop policy "members can read session players" on public.session_players;
create policy "members can read session players" on public.session_players
  for select to authenticated using (private.sees_numbers(session_id, (select auth.uid()))
    or (private.is_session_member(session_id) and user_id = (select auth.uid())));
drop policy "members can read session results" on public.session_results;
create policy "members can read session results" on public.session_results
  for select to authenticated using (private.sees_numbers(session_id, (select auth.uid()))
    or (private.is_session_member(session_id) and private.is_my_seat(player_id)));
drop policy "members can read buy-ins" on public.buy_ins;
create policy "members can read buy-ins" on public.buy_ins
  for select to authenticated using (private.sees_numbers(session_id, (select auth.uid()))
    or (private.is_session_member(session_id) and private.is_my_seat(player_id)));
drop policy "members can read their sessions' edits" on public.poker_edits;
create policy "members can read their sessions' edits" on public.poker_edits
  for select to authenticated using (private.sees_numbers(session_id, (select auth.uid()))
    or (private.is_session_member(session_id) and private.is_my_seat(player_id)));
-- A flip's price and winner give away everyone's result.
drop policy "members can read flip logs" on public.flip_logs;
create policy "members can read flip logs" on public.flip_logs
  for select to authenticated using (private.sees_numbers(session_id, (select auth.uid())));

-- Who's at the table, for a member who can't read every seat: names, who's still playing, and
-- where they finished if that shows. Your own seat has everything.
create function public.session_seats(p_session uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_view text := private.night_view(p_session, v_me);
begin
  if not private.is_session_member(p_session) then
    raise exception 'not_allowed';
  end if;
  return jsonb_build_object('view', v_view, 'seats', coalesce((
    select jsonb_agg(
             case when v_view = 'full' or coalesce(sp.user_id = v_me, false) then to_jsonb(sp)
                  else jsonb_build_object(
                    'id', sp.id, 'session_id', sp.session_id, 'user_id', sp.user_id, 'guest_id', sp.guest_id,
                    'display_name', sp.display_name, 'is_live', sp.is_live, 'created_at', sp.created_at,
                    'log', sp.log, 'post_title', sp.post_title, 'cash_out_cents', null, 'cash_out_chips', null,
                    'cash_out_approved', false, 'cash_out_approved_by', null, 'cash_out_at', null) end
             || jsonb_build_object('place', case when v_view <> 'own' then n.place end)
             order by sp.created_at)
      from public.session_players sp left join private.night_places(p_session) n on n.player_id = sp.id
     where sp.session_id = p_session), '[]'::jsonb));
end;
$$;

-- Whether someone outside the group may see this player's numbers from it.
create function private.stats_open(p_group uuid, p_user uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user = p_viewer
      or (private.profile_access(p_viewer, p_user) <> 'none'
          and private.on_profile(p_group, p_user)
          and not private.blocked_between(p_viewer, p_user));
$$;

-- Same as before, less discreet groups and ones the player keeps off their profile.
create or replace function private.can_see_player_post(p_session uuid, p_user uuid, p_viewer uuid)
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
         or p_user = p_viewer
         or (private.on_profile(s.group_id, p_user)
             and (private.profile_access(p_viewer, p_user) = 'full'
                  or (private.profile_access(p_viewer, p_user) = 'follower' and s.status = 'ended')))
       )
  );
$$;

-- Photos: as before, and everyone's from a public group's nights.
create function private.can_see_session_photo(p_session uuid, p_user uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.can_see_player_post(p_session, p_user, p_viewer)
      or (private.is_public_night(p_session, p_viewer) and not private.blocked_between(p_viewer, p_user));
$$;
drop policy "see photos you're allowed to" on public.session_photos;
create policy "see photos you're allowed to" on public.session_photos
  for select to authenticated using (private.can_see_session_photo(session_id, user_id, (select auth.uid())));
drop policy "view photos you're allowed to" on storage.objects;
create policy "view photos you're allowed to" on storage.objects
  for select to authenticated
  using (bucket_id = 'session-photos'
         and private.can_see_session_photo(private.photo_session(name), private.photo_user(name), (select auth.uid())));

-- Same as before, plus a public group's nights.
create or replace function private.can_see_session_post(p_session uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.sessions s
     where s.id = p_session and s.status = 'ended'
       and (private.can_see_group_posts(s.group_id, p_viewer)
            or private.is_public_night(s.id, p_viewer)
            or exists (select 1 from public.session_players sp
                        where sp.session_id = s.id and sp.user_id is not null
                          and private.can_see_player_post(s.id, sp.user_id, p_viewer)
                          and not private.blocked_between(p_viewer, sp.user_id)))
  );
$$;

-- 3. A night, and a leaderboard, as someone may see them -----------------------------------------

-- Every line in a group's finished nights, by person. For someone outside the group: only
-- public nights; hidden marks players whose numbers aren't theirs to see, and lone_hidden the
-- nights with exactly one of those. Guests and deleted accounts have no profile to go by, so
-- outsiders see their numbers without a name.
create function private.group_lines(p_group uuid, p_viewer uuid, p_from timestamptz, p_to timestamptz)
returns table (session_id uuid, started_at timestamptz, ended_at timestamptz, player_id uuid, who text, user_id uuid,
               name text, username text, avatar text, cents bigint, by_game jsonb, hidden boolean, lone_hidden boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with v as (select private.in_group(p_group, p_viewer) as member),
  nights as (
    select s.id, s.started_at, s.ended_at
      from public.sessions s, v
     where s.group_id = p_group and s.status = 'ended'
       and (p_from is null or s.started_at >= p_from)
       and (p_to is null or s.started_at < p_to)
       and (v.member or private.is_public_night(s.id, p_viewer))
  ),
  seats as (
    select n.id as sid, n.started_at, n.ended_at, sp.id as pid, sp.user_id as uid, sp.display_name as seat_name, sp.guest_id
      from nights n join public.session_players sp on sp.session_id = n.id
  ),
  people as (
    select u.uid, not v.member and not private.stats_open(p_group, u.uid, p_viewer) as hidden,
           -- Blocked either way: they count as hidden, and don't even show by username.
           not v.member and coalesce(private.blocked_between(p_viewer, u.uid), false) as cut
      from (select distinct uid from seats where uid is not null) u, v
  ),
  lines as (
    select t.*, coalesce(p.hidden, false) as hidden, coalesce(p.cut, false) as cut, pr.display_name as real_name, pr.username::text as username, pr.avatar_url,
           gg.display_name as guest_name,
           coalesce((select sum(r.result_cents) from public.session_results r where r.player_id = t.pid), 0)::bigint as cents,
           coalesce((select jsonb_object_agg(r.game_kind, r.result_cents) from public.session_results r where r.player_id = t.pid), '{}'::jsonb) as by_game
      from seats t
      left join people p on p.uid = t.uid
      left join public.profiles pr on pr.id = t.uid and pr.deleted_at is null
      left join public.group_guests gg on gg.id = t.guest_id
  )
  select l.sid, l.started_at, l.ended_at, l.pid,
         case when l.cut then 'blocked:' || md5(l.uid::text || p_group::text)
              else coalesce(l.uid::text, 'guest:' || l.guest_id::text, 'deleted:' || l.seat_name) end,
         case when not l.cut then l.uid end,
         case when l.cut then 'Unknown player'
              when l.hidden then '@' || l.username
              when l.uid is null and not v.member then case when l.guest_id is null then 'Former player' else 'Guest' end
              else coalesce(l.real_name, l.guest_name, l.seat_name) end,
         case when not l.cut then l.username end, case when not l.cut then l.avatar_url end, l.cents, l.by_game, l.hidden,
         count(*) filter (where l.hidden) over (partition by l.sid) = 1
    from lines l, v;
$$;

-- How many of the players you can see to show when one more is hidden. Never all of them,
-- or the hidden one would be whatever is missing.
create function private.top_places(p_open bigint)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select greatest(least(3, p_open - 1), 0);
$$;

create function private.group_board(p_group uuid, p_viewer uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with l as (select * from private.group_lines(p_group, p_viewer, p_from, p_to)),
  -- What a member of a discreet group sees of the others.
  v as (select coalesce(private.member_view(p_group, p_viewer), 'own') as sees),
  -- One night with a lone hidden player is enough: comparing two stretches would give it away.
  top as (select coalesce(bool_or(lone_hidden), false) as only_top from l),
  latest as (select session_id from l order by ended_at desc, session_id limit 1),
  people as (
    select who, max(user_id::text)::uuid as user_id, max(name) as name, max(username) as username, max(avatar) as avatar,
           bool_or(hidden) as hidden, count(distinct session_id) as nights, sum(cents)::bigint as cents,
           count(*) filter (where session_id not in (select session_id from latest)) as nights_before,
           coalesce(sum(cents) filter (where session_id not in (select session_id from latest)), 0)::bigint as cents_before
      from l group by who
  ),
  games as (
    select who, jsonb_object_agg(kind, cents) as by_game
      from (select l.who, g.key as kind, sum(g.value::bigint)::bigint as cents from l, jsonb_each_text(l.by_game) g group by l.who, g.key) x
     group by who
  ),
  ranked as (
    select p.*, rank() over (order by p.cents desc) as place, row_number() over (order by p.cents desc, p.nights desc, p.who) as pos,
           count(*) over () as open_count
      from people p where not p.hidden
  ),
  before as (select who, rank() over (order by cents_before desc) as place from people where not hidden and nights_before > 0)
  select jsonb_build_object(
    'topOnly', (select only_top from top),
    'view', (select sees from v),
    'nights', (select count(distinct session_id) from l),
    'firstNight', (select min(started_at) from l),
    'players', (select count(*) from people),
    'rows', coalesce((
      select jsonb_agg(jsonb_build_object('who', r.who, 'userId', r.user_id, 'name', r.name, 'username', r.username, 'avatar', r.avatar,
                                          'nights', r.nights, 'place', case when v.sees <> 'own' then r.place end,
                                          'cents', case when v.sees = 'full' or r.user_id = p_viewer then r.cents end,
                                          'results', case when v.sees = 'full' or r.user_id = p_viewer then coalesce(g.by_game, '{}'::jsonb) else '{}'::jsonb end,
                                          -- Places gained (or lost, below zero) since the night before last.
                                          'move', case when v.sees <> 'own' then b.place - r.place end) order by r.pos)
        from v cross join ranked r left join games g on g.who = r.who left join before b on b.who = r.who
       where (not (select only_top from top) or r.pos <= private.top_places(r.open_count))
         and (v.sees <> 'own' or r.user_id = p_viewer)), '[]'::jsonb),
    'hidden', coalesce((
      select jsonb_agg(jsonb_build_object('who', p.who, 'userId', p.user_id, 'name', p.name, 'username', p.username, 'avatar', p.avatar, 'nights', p.nights)
                       order by p.nights desc, p.name)
        from people p where p.hidden), '[]'::jsonb)
  );
$$;

-- This week's rivalry: two players who've shared at least three nights, close or one-sided.
-- It moves through the best few, one a week. Outsiders only get nights they can see in full.
create function private.group_rivalry(p_group uuid, p_viewer uuid, p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with l as (
    select * from private.group_lines(p_group, p_viewer, p_from, p_to)
     where user_id is not null and username is not null and not hidden and not lone_hidden
       and private.member_view(p_group, p_viewer) <> 'own'
  ),
  met as (
    select a.user_id as a_id, b.user_id as b_id, a.ended_at, sign(a.cents - b.cents)::int as s
      from l a join l b on b.session_id = a.session_id and a.user_id < b.user_id
  ),
  pairs as (
    select a_id, b_id, count(*) as nights, count(*) filter (where s > 0) as a_wins, count(*) filter (where s < 0) as b_wins,
           (array_agg(s order by ended_at desc))[1] as last_sign, max(ended_at) as last_at
      from met group by a_id, b_id having count(*) >= 3
  ),
  best as (
    select *, row_number() over (order by nights + 2 * greatest(abs(a_wins - b_wins), nights - abs(a_wins - b_wins)) desc, last_at desc, a_id, b_id) - 1 as n
      from (select * from pairs order by nights desc, last_at desc limit 50) p
  ),
  pick as (
    select * from best
     where n = (extract(epoch from now())::bigint / 604800) % (select least(count(*), 5) from best)
  ),
  side as (select distinct on (user_id) user_id, name, username, avatar from l)
  select jsonb_build_object(
           'nights', p.nights, 'lastAt', p.last_at,
           'lastWinner', case p.last_sign when 1 then p.a_id when -1 then p.b_id end,
           'a', jsonb_build_object('userId', a.user_id, 'name', a.name, 'username', a.username, 'avatar', a.avatar, 'wins', p.a_wins),
           'b', jsonb_build_object('userId', b.user_id, 'name', b.name, 'username', b.username, 'avatar', b.avatar, 'wins', p.b_wins))
    from pick p join side a on a.user_id = p.a_id join side b on b.user_id = p.b_id;
$$;

-- What outsiders see of one public night, by player: null to see the whole line, 'private' for
-- a player whose stats are hidden, 'top' for one left out because just one player is.
create function private.night_limits(p_session uuid, p_viewer uuid)
returns table (player_id uuid, hidden text, name text)
language sql
stable
security definer
set search_path = ''
as $$
  with s as (select * from public.sessions where id = p_session),
  l as (
    select x.* from s cross join lateral private.group_lines(s.group_id, p_viewer, s.started_at, s.started_at + interval '1 microsecond') x
     where x.session_id = p_session
  ),
  ranked as (select l.player_id, row_number() over (order by cents desc, l.player_id) as pos, count(*) over () as open_count from l where not l.hidden)
  select l.player_id,
         case when l.hidden then 'private' when l.lone_hidden and r.pos > private.top_places(r.open_count) then 'top' end,
         l.name
    from l left join ranked r on r.player_id = l.player_id;
$$;

-- One player's part of a public night for an outsider: feed_player with what's hidden taken out.
create function private.public_line(p_player public.session_players, p_viewer uuid, p_hidden text, p_name text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_player.user_id is not null and private.blocked_between(p_viewer, p_player.user_id) then
      jsonb_build_object('userId', null, 'name', 'Unknown player', 'username', null, 'avatar', null, 'title', null,
                         'results', '{}'::jsonb, 'details', '{}'::jsonb, 'log', null, 'photos', '[]'::jsonb, 'statsHidden', 'private')
    else private.feed_player(p_player)
         || jsonb_build_object('name', p_name)
         || case when p_hidden is null then '{}'::jsonb
                 else jsonb_build_object('results', '{}'::jsonb, 'details', '{}'::jsonb, 'statsHidden', p_hidden) end
  end;
$$;

-- Same as before, plus a public group's nights for people outside it, and less what a discreet
-- group keeps from its members.
create or replace function private.session_post_players(p_session uuid, p_viewer uuid, p_subject uuid default null)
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
  v_view text := private.night_view(p_session, p_viewer);
  v_out jsonb := '[]'::jsonb;
  v_limit record;
  v_unknown int := 0;
  v_player public.session_players;
  v_line jsonb;
  v_named boolean;
begin
  if not v_member and private.is_public_night(p_session, p_viewer) then
    for v_limit in
      select x.*, sp from private.night_limits(p_session, p_viewer) x join public.session_players sp on sp.id = x.player_id
       order by sp.created_at
    loop
      v_out := v_out || jsonb_build_array(private.public_line(v_limit.sp, p_viewer, v_limit.hidden, v_limit.name));
    end loop;
    return v_out;
  end if;
  for v_player in
    select * from public.session_players where session_id = p_session order by created_at
  loop
    v_line := private.feed_player(v_player);
    if not v_member then
      v_named := coalesce(v_player.user_id is not null
                 and not private.blocked_between(p_viewer, v_player.user_id)
                 and (v_player.user_id = p_viewer
                      or v_player.user_id is not distinct from p_subject
                      or private.are_friends(p_viewer, v_player.user_id)
                      or exists (select 1 from public.follows f
                                  where f.follower_id = p_viewer and f.followee_id = v_player.user_id
                                    and f.status = 'active'))
                 and private.can_see_player_post(p_session, v_player.user_id, p_viewer), false);
      if not v_named then
        v_unknown := v_unknown + 1;
        v_line := jsonb_build_object(
          'userId', null,
          'name', 'Unknown Player ' || v_unknown,
          'username', null,
          'avatar', null,
          'title', null,
          'results', v_line -> 'results',
          'details', v_line -> 'details',
          'log', null,
          'photos', '[]'::jsonb
        );
      end if;
    end if;
    v_out := v_out || jsonb_build_array(private.inside_line(v_line, v_player, p_viewer, v_view));
  end loop;
  return v_out;
end;
$$;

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
  v_view text := private.night_view(p_session, p_viewer);
  v_out jsonb := '[]'::jsonb;
  v_limit record;
  v_unknown int := 0;
  v_player public.session_players;
  v_line jsonb;
  v_named boolean;
begin
  if not v_member and private.is_public_night(p_session, p_viewer) then
    for v_limit in
      select x.*, sp from private.night_limits(p_session, p_viewer) x join public.session_players sp on sp.id = x.player_id
       where sp.user_id is distinct from p_user order by sp.created_at
    loop
      v_out := v_out || jsonb_build_array(private.public_line(v_limit.sp, p_viewer, v_limit.hidden, v_limit.name) - 'log' - 'photos' - 'title');
    end loop;
    return v_out;
  end if;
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
    v_out := v_out || jsonb_build_array(private.inside_line(jsonb_build_object(
      'name', case when v_named then v_player.display_name else 'Unknown Player ' || v_unknown end,
      -- Named players are tagged on the post: their profile opens from their name.
      'userId', case when v_named and not private.blocked_between(p_viewer, v_player.user_id) then v_player.user_id end,
      'username', case when v_named then v_line ->> 'username' end,
      'avatar', case when v_named then v_line ->> 'avatar' end,
      'results', v_line -> 'results',
      'details', v_line -> 'details'
    ), v_player, p_viewer, v_view));
  end loop;
  return v_out;
end;
$$;

-- 4. Profiles leave out discreet groups and hidden ones, except to the player themselves ------------

create or replace function public.profile_totals(p_user uuid)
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
     and (sp.user_id = (select auth.uid()) or private.on_profile(g.id, sp.user_id))
     and a.level in ('full', 'follower')
   group by g.currency, r.game_kind;
$$;

create or replace function public.profile_results(p_user uuid)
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
       and (sp.user_id = (select auth.uid()) or private.on_profile(g.id, sp.user_id))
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

create or replace function public.profile_sessions(p_user uuid, p_limit int default 50)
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
  v_mine jsonb;
begin
  if v_level = 'none' then
    return v_out;
  end if;
  for v_row in
    select s.id, s.group_id, s.name, s.started_at, s.ended_at, g.name as group_name, g.currency, g.is_personal
      from public.session_players sp
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
     where sp.user_id = p_user and s.status = 'ended'
       and (sp.user_id = (select auth.uid()) or private.on_profile(g.id, sp.user_id))
     order by s.started_at desc
     limit greatest(1, least(coalesce(p_limit, 50), 200))
  loop
    v_mine := private.feed_player((select p from public.session_players p where p.session_id = v_row.id and p.user_id = p_user));
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'sessionId', case when private.is_group_member(v_row.group_id) then v_row.id end,
      'name', v_row.name,
      'groupName', case when not v_row.is_personal then v_row.group_name end,
      'isPersonal', v_row.is_personal,
      'currency', v_row.currency,
      'startedAt', v_row.started_at,
      'endedAt', v_row.ended_at,
      'results', v_mine -> 'results',
      'details', v_mine -> 'details',
      'others', private.other_players(v_row.id, p_user, v_me),
      'playerCount', (select count(*) from public.session_players where session_id = v_row.id)
    ));
  end loop;
  return v_out;
end;
$$;

create or replace function public.bankroll_series(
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
  if cardinality(v_friends) > 10 then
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
       and (sp.user_id = (select auth.uid()) or private.on_profile(g.id, sp.user_id))
       and (p_from is null or s.ended_at >= p_from)
       and (p_to is null or s.ended_at < p_to)
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.user_id, p.display_name, s.id, s.ended_at, g.id, g.name, g.currency, g.is_personal
     order by s.ended_at, s.id;
end;
$$;

-- A private profile shows by username to people who can't see it, on its page and in search.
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
    'displayName', private.shown_name(v_me, p_user),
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

create or replace function public.search_users(p_query text)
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
  select p.id, p.username::text, private.shown_name((select auth.uid()), p.id)
    from public.profiles p, q
   where length(q.text) >= 1
     and left(lower(p.username::text), length(q.text)) = q.text
     and p.deleted_at is null
     and p.id <> (select auth.uid())
     and not private.blocked_between((select auth.uid()), p.id)
   order by length(p.username::text), p.username::text
   limit 20;
$$;

-- Inside a discreet group, the rest of what members could read about each other: totals and guests'
-- results come back empty, and the Players tab and graphs leave out nights they can't see in full.
create or replace function public.group_leaderboard(
  p_group uuid,
  p_from timestamptz default null,
  p_to timestamptz default null
)
returns table (user_id uuid, display_name text, sessions_played int, game_kind text, result_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with players as (
    select sp.id, sp.session_id, sp.user_id,
           -- Guests are keyed by guest id; deleted accounts keep their history under the saved name.
           coalesce(sp.user_id::text, 'guest:' || sp.guest_id::text, 'deleted:' || sp.display_name) as who,
           coalesce(pr.display_name, gg.display_name, sp.display_name) as name
      from public.session_players sp
      join public.sessions s on s.id = sp.session_id
      left join public.profiles pr on pr.id = sp.user_id and pr.deleted_at is null
      left join public.group_guests gg on gg.id = sp.guest_id
     where s.group_id = p_group
       and s.status = 'ended'
       and (p_from is null or s.started_at >= p_from)
       and (p_to is null or s.started_at < p_to)
       and private.is_group_member(p_group)
  ),
  played as (
    select who, count(distinct session_id)::int as n from players group by who
  )
  select (array_agg(p.user_id))[1], max(p.name), pl.n, r.game_kind,
         case when private.member_view(p_group, auth.uid()) = 'full' or p.who = auth.uid()::text then sum(r.result_cents)::bigint end
    from players p
    join public.session_results r on r.player_id = p.id
    join played pl on pl.who = p.who
   group by p.who, pl.n, r.game_kind;
$$;

create or replace function public.group_bankroll_series(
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
    select coalesce(sp.user_id::text, 'guest:' || sp.guest_id::text, 'deleted:' || sp.display_name),
           sp.user_id,
           coalesce(pr.display_name, gg.display_name, sp.display_name),
           coalesce(sp.user_id = v_me, false),
           s.id, s.ended_at, g.id, g.name, g.currency, g.is_personal,
           sum(r.result_cents)::bigint
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
      left join public.profiles pr on pr.id = sp.user_id and pr.deleted_at is null
      left join public.group_guests gg on gg.id = sp.guest_id
     where s.group_id = p_group
       and s.status = 'ended'
       and (sp.user_id = v_me or private.member_view(p_group, v_me) = 'full')
       and (p_from is null or s.ended_at >= p_from)
       and (p_to is null or s.ended_at < p_to)
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.user_id, sp.guest_id, sp.display_name, pr.display_name, gg.display_name,
              s.id, s.ended_at, g.id, g.name, g.currency, g.is_personal
     order by s.ended_at, s.id;
end;
$$;

create or replace function private.shared_sessions(
  p_me uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_game_kind text
)
returns table (
  other_id uuid,
  session_id uuid,
  title text,
  started_at timestamptz,
  ended_at timestamptz,
  group_id uuid,
  group_name text,
  currency char(3),
  my_cents bigint,
  their_cents bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select sp.session_id, sum(r.result_cents)::bigint as cents
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
     where sp.user_id = p_me
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.session_id
  ),
  theirs as (
    select sp.session_id, sp.user_id, sum(r.result_cents)::bigint as cents
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
     where sp.session_id in (select m.session_id from mine m)
       and sp.user_id is not null
       and sp.user_id <> p_me
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.session_id, sp.user_id
  )
  select t.user_id, s.id,
         coalesce(nullif(trim(s.name), ''), gp.name, g.name),
         s.started_at, s.ended_at, g.id, g.name, g.currency, m.cents, t.cents
    from mine m
    join theirs t on t.session_id = m.session_id
    join public.sessions s on s.id = m.session_id
    join public.groups g on g.id = s.group_id
    join public.profiles pr on pr.id = t.user_id and pr.deleted_at is null
    left join public.game_presets gp on gp.id = s.preset_id
   where s.status = 'ended'
     and not g.is_personal
     and private.night_view(s.id, p_me) = 'full'
     and exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id = p_me)
     and (p_from is null or s.ended_at >= p_from)
     and (p_to is null or s.ended_at < p_to)
     and not private.blocked_between(p_me, t.user_id);
$$;

create or replace function private.shared_guest_sessions(
  p_me uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_game_kind text
)
returns table (
  guest_id uuid,
  session_id uuid,
  title text,
  started_at timestamptz,
  ended_at timestamptz,
  group_id uuid,
  group_name text,
  currency char(3),
  my_cents bigint,
  their_cents bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select sp.session_id, sum(r.result_cents)::bigint as cents
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
     where sp.user_id = p_me
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.session_id
  ),
  theirs as (
    select sp.session_id, sp.guest_id, sum(r.result_cents)::bigint as cents
      from public.session_results r
      join public.session_players sp on sp.id = r.player_id
     where sp.session_id in (select m.session_id from mine m)
       and sp.guest_id is not null
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.session_id, sp.guest_id
  )
  select t.guest_id, s.id,
         coalesce(nullif(trim(s.name), ''), gp.name, g.name),
         s.started_at, s.ended_at, g.id, g.name, g.currency, m.cents, t.cents
    from mine m
    join theirs t on t.session_id = m.session_id
    join public.sessions s on s.id = m.session_id
    join public.groups g on g.id = s.group_id
    left join public.game_presets gp on gp.id = s.preset_id
   where s.status = 'ended'
     and not g.is_personal
     and private.night_view(s.id, p_me) = 'full'
     and exists (select 1 from public.group_members gm where gm.group_id = g.id and gm.user_id = p_me)
     and (p_from is null or s.ended_at >= p_from)
     and (p_to is null or s.ended_at < p_to);
$$;

create or replace function public.member_history(p_group uuid, p_user uuid default null, p_guest uuid default null)
returns table (session_id uuid, title text, started_at timestamptz, ended_at timestamptz, results jsonb, details jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  if not private.is_group_member(p_group) or num_nonnulls(p_user, p_guest) <> 1
     or (p_user is distinct from auth.uid() and private.member_view(p_group, auth.uid()) <> 'full') then
    raise exception 'not_allowed';
  end if;
  return query
    select s.id,
           coalesce(nullif(trim(s.name), ''), gp.name, g.name),
           s.started_at,
           s.ended_at,
           line.j -> 'results',
           line.j -> 'details'
      from public.session_players sp
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
      left join public.game_presets gp on gp.id = s.preset_id
     cross join lateral (select private.feed_player(sp) as j) line
     where s.group_id = p_group
       and s.status = 'ended'
       and (sp.user_id = p_user or sp.guest_id = p_guest)
     order by s.ended_at desc, s.id;
end;
$$;

create or replace function public.guest_sessions(p_guest uuid)
returns table (
  session_id uuid,
  title text,
  ended_at timestamptz,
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
  if p_guest is null or not private.can_see_guest(v_me, p_guest) then
    raise exception 'invalid_user';
  end if;

  return query
    select s.id,
           coalesce(nullif(trim(s.name), ''), gp.name, g.name),
           s.ended_at,
           case when private.night_view(s.id, v_me) = 'full' then coalesce(sum(r.result_cents), 0)::bigint end
      from public.session_players sp
      join public.sessions s on s.id = sp.session_id
      join public.groups g on g.id = s.group_id
      left join public.game_presets gp on gp.id = s.preset_id
      left join public.session_results r on r.player_id = sp.id
     where sp.guest_id = p_guest
       and s.status = 'ended'
     group by s.id, s.name, gp.name, g.name, s.ended_at
     order by s.ended_at desc, s.id;
end;
$$;

create or replace function public.my_guests()
returns table (
  id uuid,
  group_id uuid,
  group_name text,
  currency char(3),
  display_name text,
  sessions_played int,
  result_cents bigint,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select gg.id, g.id, g.name, g.currency, gg.display_name,
         (select count(distinct sp.session_id)::int
            from public.session_players sp join public.sessions s on s.id = sp.session_id
           where sp.guest_id = gg.id and s.status = 'ended'),
         (select case when private.member_view(g.id, auth.uid()) = 'full' then coalesce(sum(r.result_cents), 0)::bigint end
            from public.session_results r
            join public.session_players sp on sp.id = r.player_id
            join public.sessions s on s.id = sp.session_id
           where sp.guest_id = gg.id and s.status = 'ended'),
         gg.created_at
    from public.group_guests gg
    join public.groups g on g.id = gg.group_id
    join public.group_members gm on gm.group_id = g.id and gm.user_id = auth.uid()
   order by lower(gg.display_name), g.name;
$$;

-- 5. The feed ------------------------------------------------------------------------------------

-- Same as before, plus: nights from public groups you follow, and a group's own page (p_view
-- sessions with that group as the filter). The group link works for a public group too.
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
      union
      -- Someone's own profile or Logs: them too (can_see_player_post checks access).
      select p_user where p_user is not null
    ),
    -- Group sessions with a post for you: your groups' (Sessions, All), and any one that
    -- one of your people played (Friends, All), or that this profile's person played.
    group_sessions as (
      select s.id
        from public.sessions s
       where p_view in ('sessions', 'all')
         and p_user is null
         and (private.can_see_group_posts(s.group_id, v_me)
              or (exists (select 1 from public.group_follows f where f.group_id = s.group_id and f.user_id = v_me)
                  and private.is_public_night(s.id, v_me))
              or (p_view = 'sessions' and s.group_id = any (v_groups)
                  and (private.in_group(s.group_id, v_me) or private.is_public_night(s.id, v_me))))
      union
      select sp.session_id
        from my_people mp
        join public.session_players sp on sp.user_id = mp.user_id
        join public.sessions s on s.id = sp.session_id
        join public.groups g on g.id = s.group_id
       where p_view in ('people', 'all')
         and not g.is_personal
         and (p_user is null or sp.user_id = p_user)
         and private.can_see_player_post(s.id, sp.user_id, v_me)
         and not private.blocked_between(v_me, sp.user_id)
    ),
    candidates as (
      select 'group'::text as kind, s.id as session_id, null::uuid as user_id, s.ended_at,
             case when p_user is null then s.ended_at else s.created_at end as sort_at
        from group_sessions gs
        join public.sessions s on s.id = gs.id
       where s.status = 'ended'
         and (p_before is null or (case when p_user is null then s.ended_at else s.created_at end) < p_before)
      union all
      -- Personal logs keep their player's own post.
      select 'person', s.id, sp.user_id, s.ended_at,
             case when p_user is null then s.ended_at else s.created_at end
        from my_people mp
        join public.session_players sp on sp.user_id = mp.user_id
        join public.sessions s on s.id = sp.session_id
        join public.groups g on g.id = s.group_id
       where g.is_personal
         and (p_view = 'people' or (p_view = 'all' and p_user is null))
         and (p_user is null or sp.user_id = p_user)
         and s.status = 'ended'
         and (p_before is null or (case when p_user is null then s.ended_at else s.created_at end) < p_before)
         and private.can_see_player_post(s.id, sp.user_id, v_me)
         and not private.blocked_between(v_me, sp.user_id)
         -- In 'all', your own personal logs already show as the group's post.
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
    if v_item.kind = 'group' then
      v_players := private.session_post_players(v_item.session_id, v_me, p_user);
    else
      v_players := '[]'::jsonb;
      for v_player in
        select * from public.session_players
         where session_id = v_item.session_id and user_id = v_item.user_id
         order by created_at
      loop
        v_players := v_players || jsonb_build_array(private.feed_player(v_player));
      end loop;
    end if;
    v_key := v_item.kind || ':' || v_item.session_id || ':' || coalesce(v_item.user_id::text, '');
    v_out := v_out || jsonb_build_array(jsonb_build_object(
      'key', v_key,
      'seen', exists (select 1 from public.feed_seen where user_id = v_me and post_key = v_key),
      'kind', v_item.kind,
      'sessionId', case when v_item.i_am_member then v_item.session_id end,
      'groupId', case when not v_item.is_personal and (v_item.i_am_member or private.can_open_public_group(v_item.group_id, v_me)) then v_item.group_id end,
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

-- 6. Comments: members first, likes, and following to comment ---------------------------------------

create or replace function private.comment_json(p_comment public.post_comments, p_viewer uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_comment.id,
    'userId', p_comment.user_id,
    -- A private player goes by their username to people who can't see their profile.
    'name', private.shown_name(p_viewer, pr.id),
    -- Who's in a private group is only shown to the people in it.
    'isMember', exists (select 1 from public.sessions s join public.groups g on g.id = s.group_id
                         where s.id = p_comment.session_id and not g.is_personal
                           and (g.visibility = 'public' or private.in_group(g.id, p_viewer))
                           and private.in_group(g.id, pr.id)),
    'isFollower', exists (select 1 from public.sessions s join public.group_follows f on f.group_id = s.group_id
                           join public.groups g on g.id = s.group_id
                           where s.id = p_comment.session_id and g.visibility = 'public' and f.user_id = pr.id),
    'likes', (select count(*) from public.comment_likes where comment_id = p_comment.id),
    'liked', exists (select 1 from public.comment_likes where comment_id = p_comment.id and user_id = p_viewer),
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

create or replace function public.post_comments(p_key text)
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
    -- The group's members first, then everyone else, each oldest first.
    select jsonb_agg(x.j order by (x.j ->> 'isMember')::boolean desc, x.created_at, x.id)
      from (select private.comment_json(c, v_me) as j, c.created_at, c.id
              from private.post_comment_rows(v_post.session_id, v_post.post_user, v_me) c) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.add_post_comment(p_key text, p_body text)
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
  -- Seeing a public group's night isn't enough to comment on it: you play there, follow it,
  -- or know someone who played.
  if v_post.post_user is null and private.is_public_night(v_post.session_id, v_me)
     and not exists (select 1 from public.sessions s where s.id = v_post.session_id
                        and (private.in_group(s.group_id, v_me)
                             or exists (select 1 from public.group_follows f where f.group_id = s.group_id and f.user_id = v_me)))
     and not exists (select 1 from public.session_players sp where sp.session_id = v_post.session_id
                        and sp.user_id is not null and private.can_see_player_post(sp.session_id, sp.user_id, v_me)
                        and (private.are_friends(v_me, sp.user_id)
                             or exists (select 1 from public.follows f where f.follower_id = v_me and f.followee_id = sp.user_id and f.status = 'active'))) then
    raise exception 'follow_to_comment';
  end if;
  if v_body is null then
    raise exception 'empty_comment';
  end if;
  insert into public.post_comments (session_id, post_user, user_id, body)
  values (v_post.session_id, v_post.post_user, v_me, v_body)
  returning * into v_row;
  return private.comment_json(v_row, v_me);
end;
$$;

-- Likes a comment you can see, or takes it back.
create function public.toggle_comment_like(p_comment uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_row public.post_comments;
begin
  select * into v_row from public.post_comments where id = p_comment;
  if not found or private.blocked_between(v_me, v_row.user_id) then
    raise exception 'not_found';
  end if;
  perform private.post_from_key(case when v_row.post_user is null then 'group:' || v_row.session_id || ':'
                                     else 'person:' || v_row.session_id || ':' || v_row.post_user end, v_me);
  delete from public.comment_likes where comment_id = p_comment and user_id = v_me;
  if not found then
    insert into public.comment_likes (comment_id, user_id) values (p_comment, v_me);
  end if;
  return private.comment_json(v_row, v_me);
end;
$$;

-- 7. A group's page ------------------------------------------------------------------------------

create function private.check_can_open_group(p_group uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if not private.in_group(p_group, v_me) and not private.can_open_public_group(p_group, v_me) then
    raise exception 'not_found';
  end if;
  return v_me;
end;
$$;

create function private.season_start(p_season public.seasons)
returns timestamptz
language sql
stable
set search_path = ''
as $$ select p_season.starts_on::timestamp at time zone p_season.time_zone; $$;
create function private.season_end(p_season public.seasons)
returns timestamptz
language sql
stable
set search_path = ''
as $$ select (p_season.ends_on + 1)::timestamp at time zone p_season.time_zone; $$;

-- The top of the page, for members and (when it's public) anyone.
create function public.group_page(p_group uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.check_can_open_group(p_group);
  v_group public.groups;
  v_member boolean := private.in_group(p_group, v_me);
begin
  select * into v_group from public.groups where id = p_group;
  return jsonb_build_object(
    'id', v_group.id, 'name', v_group.name, 'avatar', v_group.avatar_url, 'description', v_group.description,
    'currency', v_group.currency, 'visibility', v_group.visibility, 'publicSince', v_group.public_since,
    -- The owner's setting, and what it leaves you.
    'memberView', v_group.member_view, 'myView', private.member_view(p_group, v_me),
    'isMember', v_member,
    'host', private.shown_name(v_me, v_group.owner_id),
    'followers', (select count(*) from public.group_follows f where f.group_id = p_group and not private.in_group(p_group, f.user_id)),
    'players', (select count(*) from public.group_members where group_id = p_group),
    'nights', (select count(*) from public.sessions s where s.group_id = p_group and s.status = 'ended'
                  and (v_member or private.is_public_night(s.id, v_me))),
    'following', exists (select 1 from public.group_follows where group_id = p_group and user_id = v_me),
    'asked', exists (select 1 from public.group_join_requests where group_id = p_group and user_id = v_me),
    'canAsk', not v_member and v_group.ask_to_join,
    'hostId', v_group.owner_id,
    -- For a member: whether to tell them it's public now, and whether it's on their profile.
    'tellPublic', v_group.visibility = 'public' and exists (
      select 1 from public.group_members m where m.group_id = p_group and m.user_id = v_me
         and (m.public_seen_at is null or m.public_seen_at < v_group.public_since)),
    'onProfile', not exists (select 1 from public.hidden_groups where group_id = p_group and user_id = v_me)
  );
end;
$$;

-- What an invite code shows before you ask to join: the group's name, picture, bio and host.
-- The rest is for members (or its public page).
create function public.group_from_code(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_group public.groups;
begin
  select * into v_group from public.groups g
   where upper(g.invite_token) = private.clean_invite_code(p_token) and not g.is_personal;
  if not found
     or exists (select 1 from public.blocks where blocker_id = v_group.owner_id and blocked_id = v_me)
     or exists (select 1 from public.group_bans b where b.group_id = v_group.id and b.user_id = v_me) then
    raise exception 'invalid_invite';
  end if;
  return jsonb_build_object(
    'id', v_group.id, 'name', v_group.name, 'avatar', v_group.avatar_url, 'description', v_group.description,
    'visibility', v_group.visibility,
    'isMember', private.in_group(v_group.id, v_me),
    'host', private.shown_name(v_me, v_group.owner_id),
    'asked', exists (select 1 from public.group_join_requests where group_id = v_group.id and user_id = v_me)
  );
end;
$$;

-- A leaderboard for any stretch of time: place, nights, results by game and places moved.
create function public.group_board(p_group uuid, p_from timestamptz default null, p_to timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return private.group_board(p_group, private.check_can_open_group(p_group), p_from, p_to);
end;
$$;

create function public.group_rivalry(p_group uuid, p_from timestamptz default null, p_to timestamptz default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return private.group_rivalry(p_group, private.check_can_open_group(p_group), p_from, p_to);
end;
$$;

-- A group's seasons, newest first, with who's leading (or won). Outsiders get the ones that
-- ran at least partly while the group was public.
create function public.group_seasons(p_group uuid)
returns table (id uuid, name text, starts_on date, ends_on date, starts_at timestamptz, ends_at timestamptz, nights int, leader text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.check_can_open_group(p_group);
  v_since timestamptz;
  v_season public.seasons;
  v_board jsonb;
begin
  if not private.in_group(p_group, v_me) then
    select public_since into v_since from public.groups g where g.id = p_group;
  end if;
  for v_season in select * from public.seasons s where s.group_id = p_group order by s.starts_on desc loop
    id := v_season.id; name := v_season.name; starts_on := v_season.starts_on; ends_on := v_season.ends_on;
    starts_at := private.season_start(v_season); ends_at := private.season_end(v_season);
    continue when v_since is not null and ends_at <= v_since;
    v_board := private.group_board(p_group, v_me, starts_at, ends_at);
    nights := (v_board ->> 'nights')::int;
    leader := case when v_board ->> 'view' <> 'own' then v_board -> 'rows' -> 0 ->> 'name' end;
    return next;
  end loop;
end;
$$;

create function public.follow_group(p_group uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if not coalesce(p_on, false) then
    delete from public.group_follows where group_id = p_group and user_id = v_me;
    return;
  end if;
  perform private.check_can_open_group(p_group);
  insert into public.group_follows (group_id, user_id) values (p_group, v_me) on conflict do nothing;
end;
$$;

-- Asks to join a public group from its page. An owner or admin still approves.
create function public.ask_to_join(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.check_can_open_group(p_group);
begin
  if private.in_group(p_group, v_me) then
    raise exception 'already_member';
  end if;
  if not (select g.ask_to_join from public.groups g where g.id = p_group) then
    raise exception 'code_only';
  end if;
  insert into public.group_join_requests (group_id, user_id) values (p_group, v_me) on conflict do nothing;
end;
$$;

-- Public groups by name, most followed first. With nothing typed: the ones you follow.
create function public.search_groups(p_query text default null)
returns table (id uuid, name text, avatar_url text, followers int, players int, following boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (select nullif(btrim(p_query), '') as text, private.require_user() as me)
  select g.id, g.name, g.avatar_url,
         (select count(*)::int from public.group_follows f where f.group_id = g.id and not private.in_group(g.id, f.user_id)) as followers,
         (select count(*)::int from public.group_members m where m.group_id = g.id),
         mine.on
    from public.groups g cross join q
   cross join lateral (select exists (select 1 from public.group_follows f where f.group_id = g.id and f.user_id = q.me) as on) mine
   where g.visibility = 'public' and private.can_open_public_group(g.id, q.me)
     and case when q.text is null then mine.on and not private.in_group(g.id, q.me)
              else strpos(lower(g.name), lower(left(q.text, 60))) > 0 end
   order by 4 desc, lower(g.name), g.id
   limit 30;
$$;

-- 8. Settings ------------------------------------------------------------------------------------

-- Who can see the group. The owner only: it changes what strangers see of everyone in it.
create function public.set_group_visibility(p_group uuid, p_visibility text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_group public.groups;
begin
  select * into v_group from public.groups where id = p_group for update;
  if not found or v_group.owner_id is distinct from v_me or v_group.is_personal then
    raise exception 'not_allowed';
  end if;
  if p_visibility is null or p_visibility not in ('private', 'public', 'discreet') then
    raise exception 'invalid_setting';
  end if;
  if p_visibility = v_group.visibility then
    return;
  end if;
  update public.groups
     set visibility = p_visibility,
         member_view = 'full',
         -- Each time it goes public starts afresh, so nights played in private stay that way.
         public_since = case when p_visibility = 'public' then now() end
   where id = p_group;
  update public.group_members set public_seen_at = now() where group_id = p_group and user_id = v_me;
end;
$$;

-- What members of a discreet group see of each other's numbers. The owner only.
create function public.set_member_view(p_group uuid, p_view text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_group public.groups;
begin
  select * into v_group from public.groups where id = p_group for update;
  if not found or v_group.owner_id is distinct from v_me then
    raise exception 'not_allowed';
  end if;
  if p_view is null or p_view not in ('full', 'ranks', 'own') or v_group.visibility <> 'discreet' then
    raise exception 'invalid_setting';
  end if;
  update public.groups set member_view = p_view where id = p_group;
end;
$$;

create function public.set_ask_to_join(p_group uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  perform private.require_group_manager(p_group);
  update public.groups set ask_to_join = coalesce(p_on, true) where id = p_group;
end;
$$;

-- Keeps a group off your profile (and your numbers off its public page), or puts it back.
create function public.set_group_on_profile(p_group uuid, p_on boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if p_on then
    delete from public.hidden_groups where group_id = p_group and user_id = v_me;
    return;
  end if;
  if not private.in_group(p_group, v_me)
     and not exists (select 1 from public.session_players sp join public.sessions s on s.id = sp.session_id
                      where s.group_id = p_group and sp.user_id = v_me) then
    raise exception 'not_allowed';
  end if;
  insert into public.hidden_groups (user_id, group_id) values (v_me, p_group) on conflict do nothing;
end;
$$;

create function public.public_group_seen(p_group uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.group_members set public_seen_at = now() where group_id = p_group and user_id = auth.uid();
$$;

-- Makes a season, or changes one (p_season). Owners and admins. Seasons can't overlap.
create function public.save_season(p_group uuid, p_name text, p_starts_on date, p_ends_on date, p_time_zone text, p_season uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_name text := private.clean_text(p_name, 40);
  v_clash text;
  v_id uuid;
begin
  perform private.require_group_manager(p_group);
  perform 1 from public.groups where id = p_group for update;
  if v_name is null then
    raise exception 'invalid_name';
  end if;
  if p_starts_on is null or p_ends_on is null or p_ends_on < p_starts_on
     or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'invalid_dates';
  end if;
  select s.name into v_clash from public.seasons s
   where s.group_id = p_group and s.id is distinct from p_season
     and s.starts_on <= p_ends_on and s.ends_on >= p_starts_on
   order by s.starts_on limit 1;
  if v_clash is not null then
    raise exception 'season_overlaps' using detail = v_clash;
  end if;
  if p_season is null then
    insert into public.seasons (group_id, name, starts_on, ends_on, time_zone, created_by)
    values (p_group, v_name, p_starts_on, p_ends_on, p_time_zone, v_me) returning id into v_id;
  else
    update public.seasons set name = v_name, starts_on = p_starts_on, ends_on = p_ends_on
     where id = p_season and group_id = p_group returning id into v_id;
    if v_id is null then
      raise exception 'not_found';
    end if;
  end if;
  return v_id;
end;
$$;

create function public.delete_season(p_season uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid;
begin
  perform private.require_user();
  select group_id into v_group from public.seasons where id = p_season;
  if v_group is null then
    raise exception 'not_found';
  end if;
  perform private.require_group_manager(v_group);
  delete from public.seasons where id = p_season;
end;
$$;

-- 9. The app's new name --------------------------------------------------------------------------

-- Same as before, with the new name kept back as a username too.
create or replace function public.claim_username(p_username text, p_display_name text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_username text := lower(trim(p_username));
  v_display text := trim(p_display_name);
  v_profile public.profiles;
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;

  if v_username !~ '^[a-z][a-z0-9_]{2,19}$'
     or v_username in ('admin', 'administrator', 'support', 'help', 'staff', 'moderator', 'mod',
                       'official', 'basementbankrolls', 'basement_bankrolls',
                       'basementpoker', 'basement_poker', 'system', 'root',
                       'null', 'undefined', 'unknown_player', 'deleted_player') then
    raise exception 'invalid_username';
  end if;

  if v_display is null or length(v_display) = 0 or length(v_display) > 40 then
    raise exception 'invalid_display_name';
  end if;

  begin
    insert into public.profiles (id, username, display_name)
    values (v_user, v_username, v_display)
    on conflict (id) do update
      set username = excluded.username, display_name = excluded.display_name
    returning * into v_profile;
  exception when unique_violation then
    raise exception 'username_taken';
  end;

  return v_profile;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'in_group(uuid, uuid)', 'can_open_public_group(uuid, uuid)', 'is_public_night(uuid, uuid)', 'on_profile(uuid, uuid)', 'shown_name(uuid, uuid)',
    'stats_open(uuid, uuid, uuid)', 'group_lines(uuid, uuid, timestamptz, timestamptz)', 'top_places(bigint)',
    'group_board(uuid, uuid, timestamptz, timestamptz)', 'group_rivalry(uuid, uuid, timestamptz, timestamptz)',
    'night_limits(uuid, uuid)', 'public_line(public.session_players, uuid, text, text)', 'check_can_open_group(uuid)',
    'season_start(public.seasons)', 'season_end(public.seasons)', 'can_see_session_photo(uuid, uuid, uuid)',
    'member_view(uuid, uuid)', 'night_view(uuid, uuid)', 'sees_numbers(uuid, uuid)', 'night_places(uuid)',
    'inside_line(jsonb, public.session_players, uuid, text)'
  ] loop
    execute format('revoke all on function private.%s from public', f);
  end loop;
  grant execute on function private.can_see_session_photo(uuid, uuid, uuid) to authenticated;
  grant execute on function private.sees_numbers(uuid, uuid) to authenticated;
  foreach f in array array[
    'toggle_comment_like(uuid)', 'group_page(uuid)', 'group_from_code(text)', 'group_board(uuid, timestamptz, timestamptz)',
    'group_rivalry(uuid, timestamptz, timestamptz)', 'group_seasons(uuid)', 'follow_group(uuid, boolean)', 'ask_to_join(uuid)',
    'search_groups(text)', 'set_group_visibility(uuid, text)', 'set_ask_to_join(uuid, boolean)',
    'set_member_view(uuid, text)', 'session_seats(uuid)',
    'set_group_on_profile(uuid, boolean)', 'public_group_seen(uuid)', 'save_season(uuid, text, date, date, text, uuid)', 'delete_season(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
