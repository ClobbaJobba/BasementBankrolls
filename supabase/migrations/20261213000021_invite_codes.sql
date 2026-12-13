-- Invite codes instead of links (Lucas, 2026-12-13): every group gets a short code like
-- K7QM3P that people type into "Join a group". Codes use only letters and numbers that
-- are hard to mix up (no O/0, I/1). Joining still sends a request the owner approves.
-- The old 32-character link tokens are replaced, so old links stop working.

create or replace function private.new_invite_token()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- 32 characters
  v_bytes bytea;
  v_code text;
begin
  loop
    v_bytes := extensions.gen_random_bytes(6);
    v_code := '';
    for i in 0..5 loop
      -- 256 is a multiple of 32, so every character is equally likely.
      v_code := v_code || substr(v_alphabet, 1 + (get_byte(v_bytes, i) % 32), 1);
    end loop;
    exit when not exists (select 1 from public.groups where invite_token = v_code);
  end loop;
  return v_code;
end;
$$;

-- Give every existing group a code (one at a time, so two can't get the same one).
do $$
declare
  v_group uuid;
begin
  for v_group in select id from public.groups loop
    update public.groups set invite_token = private.new_invite_token() where id = v_group;
  end loop;
end;
$$;

-- Codes are matched without caring about case, spaces or dashes ("k7q-m3p" works).
create or replace function private.clean_invite_code(p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
$$;
grant execute on function private.clean_invite_code(text) to authenticated;

create or replace function public.request_to_join(p_token text)
returns table (group_id uuid, group_name text, status text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups;
begin
  select * into v_group from public.groups g where upper(g.invite_token) = private.clean_invite_code(p_token);
  if not found then
    raise exception 'invalid_invite';
  end if;
  if exists (select 1 from public.group_members m where m.group_id = v_group.id and m.user_id = v_user) then
    return query select v_group.id, v_group.name, 'member'::text;
    return;
  end if;
  if exists (select 1 from public.blocks where blocker_id = v_group.owner_id and blocked_id = v_user) then
    raise exception 'invalid_invite';  -- same message as a bad code, so the block isn't revealed
  end if;
  insert into public.group_join_requests (group_id, user_id) values (v_group.id, v_user)
  on conflict do nothing;
  return query select v_group.id, v_group.name, 'requested'::text;
end;
$$;
