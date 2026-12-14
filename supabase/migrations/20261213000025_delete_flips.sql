-- Deleting flips (Lucas, 2026-12-13): the people who can edit a flip can delete it too.
--
-- delete_session already lets whoever made a session, or the group owner, delete it once
-- it has ended. For a game that's only logged after the fact (game_kinds.live_sessions is
-- false, i.e. flips), group admins can now delete it as well, matching save_flip's edit
-- rule. That also covers old flips sessions from before flips were logs.

create or replace function public.delete_session(p_session uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_session public.sessions;
  v_role text;
  v_logged boolean;
  v_paths text[];
begin
  select * into v_session from public.sessions where id = p_session for update;
  if not found or not private.is_group_member(v_session.group_id) then
    raise exception 'not_allowed';
  end if;
  v_role := private.my_group_role(v_session.group_id);
  select not live_sessions into v_logged from public.game_kinds where key = v_session.game_kind;
  if v_session.created_by is distinct from v_me
     and v_role is distinct from 'owner'
     and not (v_logged and v_role = 'admin') then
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
