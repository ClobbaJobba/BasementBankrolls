-- Guest players (Lucas, 2026-12-17). People at the table who don't have an account can
-- still be tracked: a guest belongs to one group, the host seats them in a session and
-- enters their buy-ins and cash-out, and their results count like anyone else's. When the
-- guest later makes an account and joins the group, an owner or admin merges the guest into
-- that account: every seat the guest had becomes theirs, and the guest is deleted.
--
-- A guest's seat is a session_players row with no user_id and a guest_id. Rows with neither
-- are still what's left of a deleted account.

-- Guests -----------------------------------------------------------------------------

create table public.group_guests (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  display_name text not null check (length(trim(display_name)) between 1 and 40),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.group_guests is 'A player without an account, tracked in one group until merged into a real account.';

-- One guest per name per group, ignoring upper/lower case.
create unique index group_guests_group_name_idx on public.group_guests (group_id, lower(display_name));

alter table public.group_guests enable row level security;
create policy group_guests_select on public.group_guests
  for select to authenticated using (private.is_group_member(group_id));
grant select on public.group_guests to authenticated;

alter table public.session_players
  add column guest_id uuid references public.group_guests (id) on delete set null,
  add constraint session_players_guest_once unique (session_id, guest_id),
  add constraint session_players_guest_or_user check (guest_id is null or user_id is null);
comment on column public.session_players.guest_id is 'Set for a guest''s seat (user_id is then null). Moved to user_id when the guest is merged into an account.';
create index session_players_guest_idx on public.session_players (guest_id) where guest_id is not null;

-- Adding a guest to a group ----------------------------------------------------------

-- Anyone in the group can add a guest. Adding a name that's already a guest returns that
-- guest, so tapping Add twice doesn't make two.
create function public.add_guest(p_group uuid, p_name text)
returns public.group_guests
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_guest public.group_guests;
begin
  if private.my_group_role(p_group) is null
     or (select is_personal from public.groups where id = p_group) then
    raise exception 'not_allowed';
  end if;
  if length(v_name) not between 1 and 40 then
    raise exception 'invalid_name';
  end if;
  select * into v_guest from public.group_guests
   where group_id = p_group and lower(display_name) = lower(v_name);
  if found then
    return v_guest;
  end if;
  insert into public.group_guests (group_id, display_name, created_by)
  values (p_group, v_name, v_user)
  returning * into v_guest;
  return v_guest;
end;
$$;

-- Seating a guest in a session -------------------------------------------------------

-- Only the host seats a guest, since the host is the one who enters a guest's numbers. A
-- guest can only be in one live session at a time, like everyone else.
create function public.add_guest_to_session(p_session uuid, p_guest uuid)
returns public.session_players
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_guest public.group_guests;
  v_player public.session_players;
begin
  perform private.require_user();
  select * into v_session from public.sessions where id = p_session;
  if not found or v_session.owner_id is distinct from auth.uid() then
    raise exception 'not_allowed';
  end if;
  if v_session.status <> 'live' then
    raise exception 'session_ended';
  end if;
  select * into v_guest from public.group_guests where id = p_guest;
  if not found or v_guest.group_id <> v_session.group_id then
    raise exception 'not_found';
  end if;
  select * into v_player from public.session_players where session_id = p_session and guest_id = p_guest;
  if found then
    return v_player;
  end if;
  if exists (select 1 from public.session_players where guest_id = p_guest and is_live) then
    raise exception 'guest_in_live_session';
  end if;
  insert into public.session_players (session_id, guest_id, display_name)
  values (p_session, p_guest, v_guest.display_name)
  returning * into v_player;
  return v_player;
end;
$$;

-- Guests you can see -----------------------------------------------------------------

-- Every guest in your groups, with how many sessions they've played and their net there.
create function public.my_guests()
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
         (select coalesce(sum(r.result_cents), 0)::bigint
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

-- Merging a guest into an account ----------------------------------------------------

-- An owner or admin of the guest's group moves every seat the guest had to a member's
-- account, then deletes the guest. Their results, leaderboard rows and graphs follow,
-- since all of those read the seats. Refused while the guest is still in a live session
-- (finish it first), and when the guest and the account sat in the same session (that
-- would be one person twice). Returns how many sessions moved.
create function public.merge_guest(p_guest uuid, p_user uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_guest public.group_guests;
  v_name text;
  v_count int;
  v_clash text;
begin
  perform private.require_user();
  select * into v_guest from public.group_guests where id = p_guest for update;
  if not found then
    raise exception 'not_found';
  end if;
  if private.my_group_role(v_guest.group_id) not in ('owner', 'admin')
     or private.my_group_role(v_guest.group_id) is null then
    raise exception 'not_allowed';
  end if;
  if not exists (select 1 from public.group_members where group_id = v_guest.group_id and user_id = p_user) then
    raise exception 'not_member';
  end if;
  if exists (select 1 from public.session_players where guest_id = p_guest and is_live) then
    raise exception 'guest_in_live_session';
  end if;
  select string_agg(coalesce(s.name, to_char(s.started_at, 'Mon DD')), ', ' order by s.started_at) into v_clash
    from public.session_players g
    join public.session_players u on u.session_id = g.session_id and u.user_id = p_user
    join public.sessions s on s.id = g.session_id
   where g.guest_id = p_guest;
  if v_clash is not null then
    raise exception 'both_in_session' using detail = v_clash;
  end if;
  select display_name into v_name from public.profiles where id = p_user;
  update public.session_players
     set user_id = p_user, guest_id = null, display_name = v_name
   where guest_id = p_guest;
  get diagnostics v_count = row_count;
  delete from public.group_guests where id = p_guest;
  return v_count;
end;
$$;

-- Leaderboards and the group graph keep each guest as one person ---------------------

-- Same as before, but a guest is keyed by their guest id and shown under their current name.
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
  select (array_agg(p.user_id))[1], max(p.name), pl.n, r.game_kind, sum(r.result_cents)::bigint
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
       and (p_from is null or s.ended_at >= p_from)
       and (p_to is null or s.ended_at < p_to)
       and (p_game_kind is null or r.game_kind = p_game_kind)
     group by sp.user_id, sp.guest_id, sp.display_name, pr.display_name, gg.display_name,
              s.id, s.ended_at, g.id, g.name, g.currency, g.is_personal
     order by s.ended_at, s.id;
end;
$$;

-- Grants -----------------------------------------------------------------------------

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.add_guest(uuid, text)',
    'public.add_guest_to_session(uuid, uuid)',
    'public.my_guests()',
    'public.merge_guest(uuid, uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
