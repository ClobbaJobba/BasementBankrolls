-- Joining a group now needs approval (Lucas, 2026-12-13):
--   * Opening an invite link sends a join request; the group's owner or an admin approves it.
--   * Owners and admins can add someone directly by username (or from their friends list);
--     those people are in straight away.
-- join_group (instant join by link) is replaced by request_to_join.

create table public.group_join_requests (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.group_join_requests enable row level security;

-- You see your own requests; owners and admins see their group's.
create policy "requesters and group managers can read join requests" on public.group_join_requests
  for select to authenticated
  using (user_id = (select auth.uid()) or private.my_group_role(group_id) in ('owner', 'admin'));

-- True when either person has blocked the other.
create function private.blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks
     where (blocker_id = p_a and blocked_id = p_b) or (blocker_id = p_b and blocked_id = p_a)
  );
$$;

create function private.require_group_manager(p_group uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.my_group_role(p_group) is distinct from 'owner' and private.my_group_role(p_group) is distinct from 'admin' then
    raise exception 'not_allowed';
  end if;
end;
$$;

drop function public.join_group(text);

-- Opening an invite link. Returns 'requested' (waiting for approval) or 'member' (already in).
create function public.request_to_join(p_token text)
returns table (group_id uuid, group_name text, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups;
begin
  select * into v_group from public.groups g where g.invite_token = p_token;
  if not found then
    raise exception 'invalid_invite';
  end if;
  if exists (select 1 from public.group_members m where m.group_id = v_group.id and m.user_id = v_user) then
    return query select v_group.id, v_group.name, 'member'::text;
    return;
  end if;
  if exists (select 1 from public.blocks where blocker_id = v_group.owner_id and blocked_id = v_user) then
    raise exception 'invalid_invite';  -- same message as a bad link, so the block isn't revealed
  end if;
  insert into public.group_join_requests (group_id, user_id) values (v_group.id, v_user)
  on conflict do nothing;
  return query select v_group.id, v_group.name, 'requested'::text;
end;
$$;

create function public.cancel_join_request(p_group uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.group_join_requests where group_id = p_group and user_id = (select auth.uid());
$$;

create function public.approve_join_request(p_group uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  perform private.require_group_manager(p_group);
  delete from public.group_join_requests where group_id = p_group and user_id = p_user;
  if not found then
    raise exception 'no_request';
  end if;
  insert into public.group_members (group_id, user_id, role) values (p_group, p_user, 'member')
  on conflict do nothing;
end;
$$;

create function public.decline_join_request(p_group uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  perform private.require_group_manager(p_group);
  delete from public.group_join_requests where group_id = p_group and user_id = p_user;
end;
$$;

-- An owner or admin adds someone directly. They're in straight away.
create function public.add_group_member(p_group uuid, p_username text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_profile public.profiles;
begin
  perform private.require_group_manager(p_group);
  select * into v_profile from public.profiles
   where lower(username::text) = lower(trim(p_username)) and deleted_at is null;  -- usernames ignore case
  if not found or private.blocked_between(v_me, v_profile.id) then
    raise exception 'invalid_user';
  end if;
  insert into public.group_members (group_id, user_id, role) values (p_group, v_profile.id, 'member')
  on conflict do nothing;
  delete from public.group_join_requests where group_id = p_group and user_id = v_profile.id;
  return v_profile;
end;
$$;

revoke all on function private.blocked_between(uuid, uuid) from public;
revoke all on function private.require_group_manager(uuid) from public;
grant execute on function private.blocked_between(uuid, uuid) to authenticated;
grant execute on function private.require_group_manager(uuid) to authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.request_to_join(text)', 'public.cancel_join_request(uuid)',
    'public.approve_join_request(uuid, uuid)', 'public.decline_join_request(uuid, uuid)',
    'public.add_group_member(uuid, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
