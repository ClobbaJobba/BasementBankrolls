-- Task 5: claim (or change) your username.
--
-- The app calls this right after Sign in with Apple. It creates your profile the first
-- time and updates it after that. The rules match src/lib/username.ts.

create function public.claim_username(p_username text, p_display_name text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_username text := lower(trim(p_username));
  v_display text := trim(p_display_name);
  v_profile public.profiles;
begin
  if v_user is null then
    raise exception 'not_signed_in' using errcode = '42501';
  end if;

  if v_username !~ '^[a-z][a-z0-9_]{2,19}$'
     or v_username in ('admin', 'administrator', 'support', 'help', 'staff', 'moderator', 'mod',
                       'official', 'basementbankrolls', 'basement_bankrolls', 'system', 'root',
                       'null', 'undefined', 'unknown_player', 'deleted_player') then
    raise exception 'invalid_username';
  end if;

  if v_display is null or length(v_display) = 0 or length(v_display) > 40 then
    raise exception 'invalid_display_name';
  end if;

  begin
    insert into public.profiles (id, username, display_name)
    values (v_user, v_username, v_display)
    on conflict (id) do update
      set username = excluded.username, display_name = excluded.display_name
    returning * into v_profile;
  exception when unique_violation then
    raise exception 'username_taken';
  end;

  return v_profile;
end;
$$;

revoke all on function public.claim_username(text, text) from public, anon;
grant execute on function public.claim_username(text, text) to authenticated;
