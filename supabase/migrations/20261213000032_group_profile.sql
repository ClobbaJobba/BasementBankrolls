-- Group pictures and descriptions (Lucas, 2026-12-17). Owners and admins can give a group a
-- picture and a short description; every member sees them on the group page.
--  1. groups.avatar_url (the picture's path in the 'group-pictures' bucket) and
--     groups.description (up to 300 characters, or null).
--  2. A public 'group-pictures' bucket. Files live at <group id>/<file name>, and only that
--     group's owner and admins can add or remove them.
--  3. set_group_picture and set_group_description, for owners and admins only.

-- 1. Columns -------------------------------------------------------------------------

alter table public.groups
  add column avatar_url text,
  add column description text check (description is null or length(description) <= 300);

-- 2. Storage -------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('group-pictures', 'group-pictures', true, 2097152, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- True when the file's folder is a group the caller owns or helps run. Folder names that
-- aren't a group id are refused rather than raising a cast error.
create function private.can_manage_group_folder(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_folder text := split_part(p_name, '/', 1);
begin
  if v_folder !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return coalesce(private.my_group_role(v_folder::uuid), '') in ('owner', 'admin');
end;
$$;

revoke all on function private.can_manage_group_folder(text) from public;
grant execute on function private.can_manage_group_folder(text) to authenticated;

create policy "group admins upload group pictures" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'group-pictures' and private.can_manage_group_folder(name));
create policy "see group pictures" on storage.objects
  for select to authenticated
  using (bucket_id = 'group-pictures');
create policy "group admins remove group pictures" on storage.objects
  for delete to authenticated
  using (bucket_id = 'group-pictures' and private.can_manage_group_folder(name));

-- 3. Functions -----------------------------------------------------------------------

-- Sets a group's picture to a file uploaded to its folder in 'group-pictures', or clears it
-- with null. Owners and admins only.
create function public.set_group_picture(p_group uuid, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  if coalesce(private.my_group_role(p_group), '') not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
  if p_path is not null and (
       split_part(p_path, '/', 1) <> p_group::text
       or not exists (select 1 from storage.objects where bucket_id = 'group-pictures' and name = p_path)) then
    raise exception 'invalid_photo';
  end if;
  update public.groups set avatar_url = p_path where id = p_group;
end;
$$;

-- Sets a group's description. Blank text clears it. Owners and admins only.
create function public.set_group_description(p_group uuid, p_description text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_text text := nullif(trim(coalesce(p_description, '')), '');
begin
  perform private.require_user();
  if coalesce(private.my_group_role(p_group), '') not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
  if length(v_text) > 300 then
    raise exception 'invalid_description';
  end if;
  update public.groups set description = v_text where id = p_group;
end;
$$;

revoke all on function public.set_group_picture(uuid, text) from public, anon;
revoke all on function public.set_group_description(uuid, text) from public, anon;
grant execute on function public.set_group_picture(uuid, text) to authenticated;
grant execute on function public.set_group_description(uuid, text) to authenticated;
