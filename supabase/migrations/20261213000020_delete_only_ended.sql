-- A session can only be deleted after it has ended (raises session_live while it's live).

create or replace function public.delete_session(p_session uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_session public.sessions;
  v_paths text[];
begin
  select * into v_session from public.sessions where id = p_session for update;
  if not found or not private.is_group_member(v_session.group_id) then
    raise exception 'not_allowed';
  end if;
  if v_session.created_by is distinct from v_me and private.my_group_role(v_session.group_id) is distinct from 'owner' then
    raise exception 'not_allowed';
  end if;
  if v_session.status = 'live' then
    raise exception 'session_live';  -- end it first
  end if;
  select coalesce(array_agg(path), '{}') into v_paths from public.session_photos where session_id = p_session;
  delete from public.sessions where id = p_session;
  return v_paths;
end;
$$;
revoke all on function public.delete_session(uuid) from public, anon;
grant execute on function public.delete_session(uuid) to authenticated;
