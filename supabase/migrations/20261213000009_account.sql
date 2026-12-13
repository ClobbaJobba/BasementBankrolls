-- Task 10: deleting your account, blocking and reporting (both required by Apple for apps
-- where people see each other's content).

-- Deleting an account. Only the delete-account Edge Function (running with the server's
-- secret key) can call this. Past results stay in group history under the name the
-- person had, but nothing links them to the deleted account any more.
create function public.anonymize_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid;
  v_session public.sessions;
  v_next uuid;
begin
  -- Groups: leave every group; groups they owned pass to an admin, else the
  -- longest-standing member, else are deleted if empty.
  for v_group in select group_id from public.group_members where user_id = p_user and role = 'owner' loop
    delete from public.group_members where group_id = v_group and user_id = p_user;
    perform private.transfer_or_delete_group(v_group);
  end loop;
  delete from public.group_members where user_id = p_user;

  -- Live sessions they started pass to another player, so someone can still end them.
  -- A live session with nobody else in it is just removed.
  for v_session in select * from public.sessions where owner_id = p_user and status = 'live' loop
    select sp.user_id into v_next
      from public.session_players sp
     where sp.session_id = v_session.id and sp.user_id is not null and sp.user_id <> p_user
     order by sp.created_at
     limit 1;
    if v_next is null then
      delete from public.sessions where id = v_session.id;
    else
      update public.sessions set owner_id = v_next where id = v_session.id;
    end if;
  end loop;

  -- Keep their seats (and so everyone's results) but unlink them.
  update public.session_players set user_id = null, is_live = false where user_id = p_user;

  delete from public.reports where reporter_id = p_user;
  delete from public.blocks where blocker_id = p_user or blocked_id = p_user;
  delete from public.profiles where id = p_user;
end;
$$;

revoke all on function public.anonymize_user(uuid) from public, anon, authenticated;
grant execute on function public.anonymize_user(uuid) to service_role;

-- Blocking --------------------------------------------------------------------

create function public.block_user(p_user uuid)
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
end;
$$;

create function public.unblock_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.blocks where blocker_id = private.require_user() and blocked_id = p_user;
end;
$$;

create function public.report_user(p_user uuid, p_reason text)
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
  if p_reason is null or length(trim(p_reason)) not between 1 and 1000 then
    raise exception 'invalid_reason';
  end if;
  insert into public.reports (reporter_id, reported_user_id, reason) values (v_me, p_user, trim(p_reason));
end;
$$;

-- Someone the group owner has blocked can't join the group with an invite link.
create or replace function public.join_group(p_token text)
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
  if exists (select 1 from public.blocks where blocker_id = v_group.owner_id and blocked_id = v_user) then
    raise exception 'invalid_invite';  -- same message as a bad link, so the block isn't revealed
  end if;
  insert into public.group_members (group_id, user_id, role)
  values (v_group.id, v_user, 'member')
  on conflict (group_id, user_id) do nothing;
  return v_group;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['public.block_user(uuid)', 'public.unblock_user(uuid)', 'public.report_user(uuid, text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
