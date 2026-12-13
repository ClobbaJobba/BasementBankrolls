-- Task 6: groups and invite links.
--
-- All group changes go through these functions. Each one checks who is calling
-- (auth.uid()) and what they're allowed to do before writing anything.

-- The caller's role in a group, or null if they aren't a member.
create function private.my_group_role(p_group uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select m.role from public.group_members m
  where m.group_id = p_group and m.user_id = (select auth.uid());
$$;

create function private.new_invite_token()
returns text
language sql
volatile
set search_path = ''
as $$
  -- 32 random hex characters: unguessable, and safe to put in a link.
  select replace(gen_random_uuid()::text, '-', '');
$$;

create function private.require_user()
returns uuid
language plpgsql
stable
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;
  return auth.uid();
end;
$$;

create function private.check_group_fields(p_name text, p_currency text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_name is null or length(trim(p_name)) not between 1 and 60 then
    raise exception 'invalid_group_name';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'invalid_currency';
  end if;
end;
$$;

-- Create a group. The caller becomes its owner.
create function public.create_group(p_name text, p_currency text default 'USD')
returns public.groups
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_currency text := coalesce(p_currency, 'USD');
  v_group public.groups;
begin
  perform private.check_group_fields(p_name, v_currency);
  insert into public.groups (name, owner_id, currency, invite_token)
  values (trim(p_name), v_user, v_currency, private.new_invite_token())
  returning * into v_group;
  insert into public.group_members (group_id, user_id, role) values (v_group.id, v_user, 'owner');
  return v_group;
end;
$$;

-- Join a group with its invite token. Joining a group you're already in does nothing.
create function public.join_group(p_token text)
returns public.groups
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups;
begin
  select * into v_group from public.groups where invite_token = p_token;
  if not found then
    raise exception 'invalid_invite';
  end if;
  insert into public.group_members (group_id, user_id, role)
  values (v_group.id, v_user, 'member')
  on conflict (group_id, user_id) do nothing;
  return v_group;
end;
$$;

-- Change a group's name, currency, or who can start sessions. Owners and admins only.
create function public.update_group_settings(
  p_group uuid, p_name text, p_currency text, p_session_starters text
)
returns public.groups
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group public.groups;
begin
  perform private.require_user();
  if coalesce(private.my_group_role(p_group), '') not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
  perform private.check_group_fields(p_name, p_currency);
  if p_session_starters not in ('members', 'admins') then
    raise exception 'invalid_setting';
  end if;
  update public.groups
     set name = trim(p_name), currency = p_currency, session_starters = p_session_starters
   where id = p_group
  returning * into v_group;
  return v_group;
end;
$$;

-- Make a member an admin or a regular member. Owner only. Ownership moves only by leaving.
create function public.set_member_role(p_group uuid, p_user uuid, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  if coalesce(private.my_group_role(p_group), '') <> 'owner' then
    raise exception 'not_allowed';
  end if;
  if p_role not in ('admin', 'member') or p_user = auth.uid() then
    raise exception 'invalid_setting';
  end if;
  update public.group_members set role = p_role where group_id = p_group and user_id = p_user;
  if not found then
    raise exception 'not_a_member';
  end if;
end;
$$;

-- Make a new invite link; the old one stops working. Owners and admins only.
create function public.reset_invite_token(p_group uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := private.new_invite_token();
begin
  perform private.require_user();
  if coalesce(private.my_group_role(p_group), '') not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
  update public.groups set invite_token = v_token where id = p_group;
  return v_token;
end;
$$;

-- Hand a group to its next owner: the longest-standing admin, else the longest-standing
-- member. If nobody is left, the group is deleted.
create function private.transfer_or_delete_group(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next uuid;
begin
  select m.user_id into v_next
    from public.group_members m
   where m.group_id = p_group
   order by (m.role = 'admin') desc, m.created_at, m.user_id
   limit 1;
  if v_next is null then
    delete from public.groups where id = p_group;
  else
    update public.group_members set role = 'owner' where group_id = p_group and user_id = v_next;
    update public.groups set owner_id = v_next where id = p_group;
  end if;
end;
$$;

-- Leave a group. Your past results stay in its history.
create function public.leave_group(p_group uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_role text := private.my_group_role(p_group);
begin
  if v_role is null then
    raise exception 'not_a_member';
  end if;
  delete from public.group_members where group_id = p_group and user_id = v_user;
  if v_role = 'owner' then
    perform private.transfer_or_delete_group(p_group);
  end if;
end;
$$;

-- Only signed-in users may call these.
revoke all on function public.create_group(text, text) from public, anon;
revoke all on function public.join_group(text) from public, anon;
revoke all on function public.update_group_settings(uuid, text, text, text) from public, anon;
revoke all on function public.set_member_role(uuid, uuid, text) from public, anon;
revoke all on function public.reset_invite_token(uuid) from public, anon;
revoke all on function public.leave_group(uuid) from public, anon;
grant execute on function public.create_group(text, text) to authenticated;
grant execute on function public.join_group(text) to authenticated;
grant execute on function public.update_group_settings(uuid, text, text, text) to authenticated;
grant execute on function public.set_member_role(uuid, uuid, text) to authenticated;
grant execute on function public.reset_invite_token(uuid) to authenticated;
grant execute on function public.leave_group(uuid) to authenticated;

revoke all on function private.my_group_role(uuid) from public;
revoke all on function private.transfer_or_delete_group(uuid) from public;
grant execute on function private.my_group_role(uuid) to authenticated;
grant execute on function private.new_invite_token() to authenticated;
grant execute on function private.require_user() to authenticated;
grant execute on function private.check_group_fields(text, text) to authenticated;
