-- Group presets and chip stacks (Lucas, 2026-12-18). A group has its own presets and chip
-- stacks, on a Presets tab next to Leaderboard and Sessions, for anyone in the group to
-- start a session with. They're the same rows as personal ones, but owned by a group
-- (group_id) instead of a player (owner_id): exactly one of the two is set.
--
-- Who can add them is a group setting, groups.preset_editors: 'members' (anyone in the
-- group, the default) or 'admins' (owner and admins). Whoever added one (created_by) can
-- still edit or remove it, and owners and admins can edit or remove any of them.
-- Adding one of yours to a group, or saving a group's to your list, makes a copy, so
-- editing one never changes the other.

alter table public.groups
  add column preset_editors text not null default 'members' check (preset_editors in ('members', 'admins'));
comment on column public.groups.preset_editors is 'Who can add group presets and chip stacks: members or admins.';

alter table public.game_presets
  alter column owner_id drop not null,
  add column group_id uuid references public.groups (id) on delete cascade,
  add constraint game_presets_one_owner check ((owner_id is null) <> (group_id is null));
create index game_presets_group_idx on public.game_presets (group_id) where group_id is not null;
comment on column public.game_presets.group_id is 'The group whose list this preset is in (a group preset). Null for a personal one.';
comment on column public.game_presets.created_by is 'Who first made the preset, or for a group preset, who added it to the group.';

alter table public.chip_stacks
  alter column owner_id drop not null,
  add column group_id uuid references public.groups (id) on delete cascade,
  add constraint chip_stacks_one_owner check ((owner_id is null) <> (group_id is null));
create index chip_stacks_group_idx on public.chip_stacks (group_id) where group_id is not null;
comment on column public.chip_stacks.group_id is 'The group whose list this stack is in (a group stack). Null for a personal one.';

-- Reading: members of a group can read its presets and stacks too.
create or replace function private.can_read_preset(p_preset uuid, p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_owner = auth.uid()
      or exists (select 1 from public.game_presets gp where gp.id = p_preset and gp.group_id is not null and private.is_group_member(gp.group_id))
      or exists (select 1 from public.preset_shares ps where ps.preset_id = p_preset and ps.to_id = auth.uid())
      or exists (select 1 from public.sessions s where s.preset_id = p_preset and private.is_group_member(s.group_id));
$$;

create or replace function private.can_read_chip_stack(p_stack uuid, p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_owner = auth.uid()
      or exists (select 1 from public.chip_stacks cs where cs.id = p_stack and cs.group_id is not null and private.is_group_member(cs.group_id))
      or exists (select 1 from public.chip_stack_shares s where s.stack_id = p_stack and s.to_id = auth.uid());
$$;

-- Permissions -------------------------------------------------------------------------

-- Raises not_allowed unless you may add presets and stacks to this group.
create function private.check_can_add_group_items(p_group uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text := private.my_group_role(p_group);
begin
  if v_role is null then
    raise exception 'not_allowed';
  end if;
  if (select preset_editors from public.groups where id = p_group) = 'admins'
     and v_role not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
end;
$$;

-- Whether you may change or remove a group's preset or stack: you added it (and are still
-- in the group), or you're an owner or admin there.
create function private.can_edit_group_item(p_group uuid, p_created_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.my_group_role(p_group) in ('owner', 'admin'), false)
      or (p_created_by = auth.uid() and private.my_group_role(p_group) is not null);
$$;

-- A preset you may change: one of yours, or a group's you may edit. Else not_found / not_allowed.
create function private.editable_preset(p_preset uuid)
returns public.game_presets
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_preset public.game_presets;
begin
  select * into v_preset from public.game_presets where id = p_preset;
  if not found or (v_preset.owner_id is distinct from v_user and v_preset.group_id is null)
     or (v_preset.group_id is not null and not private.is_group_member(v_preset.group_id)) then
    raise exception 'not_found';
  end if;
  if v_preset.group_id is not null and not private.can_edit_group_item(v_preset.group_id, v_preset.created_by) then
    raise exception 'not_allowed';
  end if;
  return v_preset;
end;
$$;

create function private.editable_chip_stack(p_stack uuid)
returns public.chip_stacks
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_stack public.chip_stacks;
begin
  select * into v_stack from public.chip_stacks where id = p_stack;
  if not found or (v_stack.owner_id is distinct from v_user and v_stack.group_id is null)
     or (v_stack.group_id is not null and not private.is_group_member(v_stack.group_id)) then
    raise exception 'not_found';
  end if;
  if v_stack.group_id is not null and not private.can_edit_group_item(v_stack.group_id, v_stack.created_by) then
    raise exception 'not_allowed';
  end if;
  return v_stack;
end;
$$;

-- Presets -----------------------------------------------------------------------------

create function public.create_group_preset(
  p_group uuid,
  p_name text,
  p_game_kind text,
  p_settings jsonb,
  p_money_mode text default 'bank'
)
returns public.game_presets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_preset public.game_presets;
begin
  perform private.check_can_add_group_items(p_group);
  perform private.check_main_game(p_game_kind);
  perform private.check_preset_name(p_name);
  perform private.check_settings(p_game_kind, p_settings);
  perform private.check_money_mode(p_money_mode);
  insert into public.game_presets (group_id, name, game_kind, settings, created_by, money_mode)
  values (p_group, trim(p_name), p_game_kind, p_settings, v_user, p_money_mode)
  returning * into v_preset;
  return v_preset;
end;
$$;

-- Editing and deleting now also work on a group's presets, for whoever may edit them.
create or replace function public.update_preset(
  p_preset uuid,
  p_name text,
  p_settings jsonb,
  p_money_mode text default null
)
returns public.game_presets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_preset public.game_presets := private.editable_preset(p_preset);
  v_mode text := coalesce(p_money_mode, v_preset.money_mode);
begin
  perform private.check_preset_name(p_name);
  perform private.check_settings(v_preset.game_kind, p_settings);
  perform private.check_money_mode(v_mode);
  update public.game_presets set name = trim(p_name), settings = p_settings, money_mode = v_mode where id = p_preset
  returning * into v_preset;
  return v_preset;
end;
$$;

create or replace function public.delete_preset(p_preset uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.editable_preset(p_preset);
  delete from public.game_presets where id = p_preset;
end;
$$;

-- Copies a preset you can see: one of yours into a group (p_group), or a group's into your
-- own list (p_group null). A group copy counts as added by you; a copy to your list keeps
-- who first made it.
create function public.copy_preset(p_preset uuid, p_group uuid default null)
returns public.game_presets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_source public.game_presets;
  v_preset public.game_presets;
begin
  select * into v_source from public.game_presets
   where id = p_preset
     and (owner_id = v_user or (group_id is not null and private.is_group_member(group_id)));
  if not found then
    raise exception 'not_found';
  end if;
  if p_group is null then
    insert into public.game_presets (owner_id, name, game_kind, settings, created_by, money_mode)
    values (v_user, v_source.name, v_source.game_kind, v_source.settings, coalesce(v_source.created_by, v_user), v_source.money_mode)
    returning * into v_preset;
  else
    perform private.check_can_add_group_items(p_group);
    insert into public.game_presets (group_id, name, game_kind, settings, created_by, money_mode)
    values (p_group, v_source.name, v_source.game_kind, v_source.settings, v_user, v_source.money_mode)
    returning * into v_preset;
  end if;
  return v_preset;
end;
$$;

-- Only your own presets can be sent to friends (not a group's).
create or replace function public.share_preset(p_preset uuid, p_friends uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_friend uuid;
  v_count integer := 0;
  v_rows integer;
begin
  perform private.my_preset(p_preset);
  if p_friends is null or cardinality(p_friends) = 0 then
    raise exception 'invalid_user';
  end if;
  foreach v_friend in array p_friends loop
    perform private.other_user(v_friend);
    if not private.are_friends(v_user, v_friend) then
      raise exception 'not_friends';
    end if;
    insert into public.preset_shares (preset_id, from_id, to_id)
    values (p_preset, v_user, v_friend)
    on conflict (preset_id, to_id) do nothing;
    get diagnostics v_rows = row_count;
    v_count := v_count + v_rows;
  end loop;
  return v_count;
end;
$$;

-- Chip stacks -------------------------------------------------------------------------

-- Saves a new group stack (p_stack null) or changes one you may edit.
create function public.save_group_chip_stack(p_group uuid, p_stack uuid, p_name text, p_chips jsonb)
returns public.chip_stacks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_stack public.chip_stacks;
begin
  perform private.check_chip_stack(p_name, p_chips);
  if p_stack is null then
    perform private.check_can_add_group_items(p_group);
    insert into public.chip_stacks (group_id, name, chips, created_by) values (p_group, trim(p_name), p_chips, v_user)
    returning * into v_stack;
  else
    v_stack := private.editable_chip_stack(p_stack);
    if v_stack.group_id is distinct from p_group then
      raise exception 'not_found';
    end if;
    update public.chip_stacks set name = trim(p_name), chips = p_chips where id = p_stack
    returning * into v_stack;
  end if;
  return v_stack;
end;
$$;

create or replace function public.delete_chip_stack(p_stack uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.editable_chip_stack(p_stack);
  delete from public.chip_stacks where id = p_stack;
end;
$$;

-- Like copy_preset, for chip stacks.
create function public.copy_chip_stack(p_stack uuid, p_group uuid default null)
returns public.chip_stacks
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_source public.chip_stacks;
  v_stack public.chip_stacks;
begin
  select * into v_source from public.chip_stacks
   where id = p_stack
     and (owner_id = v_user or (group_id is not null and private.is_group_member(group_id)));
  if not found then
    raise exception 'not_found';
  end if;
  if p_group is null then
    insert into public.chip_stacks (owner_id, name, chips, created_by)
    values (v_user, v_source.name, v_source.chips, v_source.created_by)
    returning * into v_stack;
  else
    perform private.check_can_add_group_items(p_group);
    insert into public.chip_stacks (group_id, name, chips, created_by)
    values (p_group, v_source.name, v_source.chips, v_user)
    returning * into v_stack;
  end if;
  return v_stack;
end;
$$;

-- Starting a session: the preset can be yours or this group's.
create or replace function public.start_session(
  p_group uuid,
  p_game_kind text default 'poker_cash',
  p_settings jsonb default '{}'::jsonb,
  p_preset uuid default null,
  p_money_mode text default null
)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_game text := p_game_kind;
  v_settings jsonb := coalesce(p_settings, '{}'::jsonb);
  v_mode text := p_money_mode;
  v_preset public.game_presets;
  v_session public.sessions;
begin
  perform private.check_can_start(p_group);
  if p_preset is not null then
    select * into v_preset from public.game_presets
     where id = p_preset and (owner_id = v_user or group_id = p_group);
    if not found then
      raise exception 'not_found';
    end if;
    v_game := v_preset.game_kind;
    if v_settings = '{}'::jsonb then
      v_settings := v_preset.settings;
    end if;
    v_mode := coalesce(v_mode, v_preset.money_mode);
  end if;
  v_mode := coalesce(v_mode, 'bank');
  perform private.check_money_mode(v_mode);
  perform private.check_main_game(v_game);
  perform private.check_settings(v_game, v_settings);
  insert into public.sessions (group_id, owner_id, game_kind, settings, preset_id, money_mode)
  values (p_group, v_user, v_game, v_settings, p_preset, v_mode)
  returning * into v_session;
  perform private.add_player(v_session.id, v_user);
  return v_session;
end;
$$;

-- Group settings: who can add presets and chips. Left out, it stays as it is.
drop function public.update_group_settings(uuid, text, text, text);
create function public.update_group_settings(
  p_group uuid, p_name text, p_currency text, p_session_starters text, p_preset_editors text default null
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
  if p_session_starters not in ('members', 'admins')
     or (p_preset_editors is not null and p_preset_editors not in ('members', 'admins')) then
    raise exception 'invalid_setting';
  end if;
  update public.groups
     set name = trim(p_name), currency = p_currency, session_starters = p_session_starters,
         preset_editors = coalesce(p_preset_editors, preset_editors)
   where id = p_group
  returning * into v_group;
  return v_group;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.create_group_preset(uuid, text, text, jsonb, text)',
    'public.copy_preset(uuid, uuid)',
    'public.save_group_chip_stack(uuid, uuid, text, jsonb)',
    'public.copy_chip_stack(uuid, uuid)',
    'public.update_group_settings(uuid, text, text, text, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
revoke all on function private.check_can_add_group_items(uuid) from public;
revoke all on function private.can_edit_group_item(uuid, uuid) from public;
revoke all on function private.editable_preset(uuid) from public;
revoke all on function private.editable_chip_stack(uuid) from public;
