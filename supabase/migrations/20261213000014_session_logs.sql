-- Session names and logs, the first part of the Feed (Lucas, 2026-12-13).
--   * A session can have a name. Without one, the app shows the preset (or group) name
--     and the date, worked out on the phone so it's in the viewer's time zone.
--   * Each player writes their own log, during the game or any time after. The group's
--     post on the feed combines everyone's logs (there's no separate host log).

alter table public.sessions
  add column name text check (name is null or length(name) between 1 and 60);
alter table public.session_players
  add column log text check (log is null or length(log) between 1 and 2000);

-- Blank text clears it.
create function private.clean_text(p_text text, p_max int)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(trim(coalesce(p_text, '')), '');
begin
  if v is not null and length(v) > p_max then
    raise exception 'text_too_long';
  end if;
  return v;
end;
$$;

-- The host renames the session (blank goes back to the automatic name).
create function public.rename_session(p_session uuid, p_name text)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
begin
  perform private.require_user();
  select * into v_session from public.sessions where id = p_session for update;
  if not found or v_session.owner_id is distinct from auth.uid() then
    raise exception 'not_allowed';
  end if;
  update public.sessions set name = private.clean_text(p_name, 60) where id = p_session returning * into v_session;
  return v_session;
end;
$$;

-- Your own log for a session you played.
create function public.set_my_log(p_session uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
begin
  perform private.require_user();
  select * into v_session from public.sessions where id = p_session;
  if not found or not exists (select 1 from public.session_players where session_id = p_session and user_id = auth.uid()) then
    raise exception 'not_allowed';
  end if;
  update public.session_players set log = private.clean_text(p_text, 2000)
   where session_id = p_session and user_id = auth.uid();
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['public.rename_session(uuid, text)', 'public.set_my_log(uuid, text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
