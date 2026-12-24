-- Guest claims and fuller history.
--
-- * Someone who played as a guest before making an account can say which guest they were.
--   An owner or admin confirms it with merge_guest, which moves the guest's sessions over
--   (and deletes the guest, so any claims on them go too).
-- * member_history: every finished session a member or guest played in a group.

-- An id of its own rather than a (group_id, user_id) primary key: the API would read a table
-- keyed by its foreign keys as a second path from group_members to profiles, and the
-- lookups that join those two would stop working.
create table public.guest_claims (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  guest_id uuid not null references public.group_guests (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (group_id, user_id),
  -- Leaving the group (or being removed) takes the claim back.
  foreign key (group_id, user_id) references public.group_members (group_id, user_id) on delete cascade
);
comment on table public.guest_claims is 'A member saying a guest was them, waiting for an owner or admin. One at a time per group.';
create index guest_claims_guest_idx on public.guest_claims (guest_id);
create index guest_claims_user_idx on public.guest_claims (user_id);

alter table public.guest_claims enable row level security;
create policy "claimants and group managers read claims" on public.guest_claims
  for select to authenticated
  using (user_id = (select auth.uid()) or private.my_group_role(group_id) in ('owner', 'admin'));
grant select on public.guest_claims to authenticated;
grant all on public.guest_claims to service_role;
revoke insert, update, delete, truncate, references, trigger on public.guest_claims from authenticated;
revoke all on public.guest_claims from anon;

-- "That was me": claims a guest in a group you're in, replacing any claim you had there.
create function public.claim_guest(p_guest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_guest public.group_guests;
  v_clash text;
begin
  select * into v_guest from public.group_guests where id = p_guest;
  if not found or not private.is_group_member(v_guest.group_id) then
    raise exception 'not_found';
  end if;
  -- You can't have been a guest at a table you sat at yourself (merge_guest checks again).
  select string_agg(coalesce(s.name, to_char(s.started_at, 'Mon DD')), ', ' order by s.started_at) into v_clash
    from public.session_players g
    join public.session_players u on u.session_id = g.session_id and u.user_id = v_me
    join public.sessions s on s.id = g.session_id
   where g.guest_id = p_guest;
  if v_clash is not null then
    raise exception 'both_in_session' using detail = v_clash;
  end if;
  insert into public.guest_claims (group_id, user_id, guest_id) values (v_guest.group_id, v_me, p_guest)
  on conflict (group_id, user_id) do update set guest_id = excluded.guest_id, created_at = now();
end;
$$;

-- Takes a claim away: your own, or anyone's in a group you own or admin (saying no to it).
create function public.drop_guest_claim(p_group uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is distinct from private.require_user() then
    perform private.require_group_manager(p_group);
  end if;
  delete from public.guest_claims where group_id = p_group and user_id = p_user;
end;
$$;

-- Every finished session a member (p_user) or guest (p_guest) played in a group, newest
-- first, with their results and each game's details (poker: buy-ins and cash-out). Anyone in
-- the group can read it: they can already open each of those sessions.
create function public.member_history(p_group uuid, p_user uuid default null, p_guest uuid default null)
returns table (session_id uuid, title text, started_at timestamptz, ended_at timestamptz, results jsonb, details jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  if not private.is_group_member(p_group) or num_nonnulls(p_user, p_guest) <> 1 then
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

do $$
declare
  f text;
begin
  foreach f in array array['claim_guest(uuid)', 'drop_guest_claim(uuid, uuid)', 'member_history(uuid, uuid, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
