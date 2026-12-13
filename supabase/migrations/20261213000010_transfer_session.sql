-- Handing a live session to someone else, e.g. when the owner cashes out early but the
-- game keeps going. The current owner can hand it to anyone still playing (no chip stack
-- yet) who is still in the group; a group owner or admin can also take it over
-- (say the starter left or their phone died).
create function public.transfer_session_owner(p_session uuid, p_new_owner uuid)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_session public.sessions;
begin
  select * into v_session from public.sessions where id = p_session for update;
  if not found or not private.is_group_member(v_session.group_id) then
    raise exception 'not_allowed';
  end if;
  if v_session.owner_id is distinct from v_me
     and private.my_group_role(v_session.group_id) not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
  if v_session.status = 'ended' then
    raise exception 'session_ended';
  end if;
  if not exists (
       select 1 from public.session_players sp
         join public.group_members m on m.group_id = v_session.group_id and m.user_id = sp.user_id
        where sp.session_id = p_session and sp.user_id = p_new_owner and sp.is_live
     ) then
    raise exception 'invalid_new_owner';
  end if;
  update public.sessions set owner_id = p_new_owner where id = p_session returning * into v_session;
  return v_session;
end;
$$;

revoke all on function public.transfer_session_owner(uuid, uuid) from public, anon;
grant execute on function public.transfer_session_owner(uuid, uuid) to authenticated;
