-- Personal presets (Lucas, 2026-12-17). Presets belong to a player, not a group: your
-- presets go with you to every group you start a game in. You can share a preset with
-- friends; a friend who adds it gets their own copy, which remembers who created it
-- (created_by), so the app can show "Created by Alice" under it.
--
-- Existing group presets: every member of the group gets their own copy, so nobody loses
-- a preset they used. The original row goes to whoever created it (or the group owner if
-- they've left), so past sessions keep pointing at it.

alter table public.game_presets
  add column owner_id uuid references public.profiles (id) on delete cascade;
comment on column public.game_presets.owner_id is 'The player whose list this preset is in.';
comment on column public.game_presets.created_by is 'Who first made the preset. Differs from owner_id for a preset added from a friend''s share.';

update public.game_presets gp
   set owner_id = case
     when gp.created_by is not null
          and exists (select 1 from public.group_members gm where gm.group_id = gp.group_id and gm.user_id = gp.created_by)
       then gp.created_by
     else (select g.owner_id from public.groups g where g.id = gp.group_id)
   end;

insert into public.game_presets (owner_id, group_id, name, game_kind, settings, created_by, created_at, money_mode)
select gm.user_id, gp.group_id, gp.name, gp.game_kind, gp.settings, gp.created_by, gp.created_at, gp.money_mode
  from public.game_presets gp
  join public.group_members gm on gm.group_id = gp.group_id
 where gm.user_id is distinct from gp.owner_id;

-- A preset whose group had no owner (shouldn't happen) has nobody to belong to.
delete from public.game_presets where owner_id is null and id not in (select preset_id from public.sessions where preset_id is not null);
update public.game_presets set owner_id = created_by where owner_id is null and created_by is not null;
delete from public.game_presets where owner_id is null;

alter table public.game_presets alter column owner_id set not null;
drop policy "members can read their group's presets" on public.game_presets;
alter table public.game_presets drop column group_id;
create index game_presets_owner_idx on public.game_presets (owner_id);

-- Sharing ----------------------------------------------------------------------------

-- A preset you've sent a friend that they haven't added or dismissed yet.
create table public.preset_shares (
  id uuid primary key default gen_random_uuid(),
  preset_id uuid not null references public.game_presets (id) on delete cascade,
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (preset_id, to_id),
  check (from_id <> to_id)
);
create index preset_shares_to_idx on public.preset_shares (to_id);

alter table public.preset_shares enable row level security;
create policy preset_shares_select on public.preset_shares
  for select to authenticated using ((select auth.uid()) in (from_id, to_id));
grant select on public.preset_shares to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.preset_shares from authenticated;
revoke all on public.preset_shares from anon;

-- Who can read a preset: its owner, a friend it was shared with (to see what they'd add),
-- and members of a group that played a session from it (for the session's name).
create function private.can_read_preset(p_preset uuid, p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_owner = auth.uid()
      or exists (select 1 from public.preset_shares ps where ps.preset_id = p_preset and ps.to_id = auth.uid())
      or exists (select 1 from public.sessions s where s.preset_id = p_preset and private.is_group_member(s.group_id));
$$;
revoke all on function private.can_read_preset(uuid, uuid) from public;
grant execute on function private.can_read_preset(uuid, uuid) to authenticated;

create policy game_presets_select on public.game_presets
  for select to authenticated using (private.can_read_preset(id, owner_id));

-- Managing your presets ----------------------------------------------------------------

drop function public.create_preset(uuid, text, text, jsonb, text);
drop function public.update_preset(uuid, text, jsonb, text);
drop function public.delete_preset(uuid);

create function private.check_preset_name(p_name text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_name is null or length(trim(p_name)) not between 1 and 40 then
    raise exception 'invalid_preset_name';
  end if;
end;
$$;

create function public.create_preset(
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
  perform private.check_main_game(p_game_kind);
  perform private.check_preset_name(p_name);
  perform private.check_settings(p_game_kind, p_settings);
  perform private.check_money_mode(p_money_mode);
  insert into public.game_presets (owner_id, name, game_kind, settings, created_by, money_mode)
  values (v_user, trim(p_name), p_game_kind, p_settings, v_user, p_money_mode)
  returning * into v_preset;
  return v_preset;
end;
$$;

-- Your own preset, or not_found.
create function private.my_preset(p_preset uuid)
returns public.game_presets
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_preset public.game_presets;
begin
  select * into v_preset from public.game_presets where id = p_preset and owner_id = private.require_user();
  if not found then
    raise exception 'not_found';
  end if;
  return v_preset;
end;
$$;

-- Left out, editing a preset keeps its money mode.
create function public.update_preset(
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
  v_preset public.game_presets := private.my_preset(p_preset);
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

-- Deleting a preset also withdraws any shares of it nobody has added yet. Friends who
-- already added it keep their copy.
create function public.delete_preset(p_preset uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.my_preset(p_preset);
  delete from public.game_presets where id = p_preset;
end;
$$;

-- Sharing with friends -----------------------------------------------------------------

-- Sends one of your presets to some of your friends. Returns how many new shares were made
-- (a friend who already has it waiting isn't sent it twice).
create function public.share_preset(p_preset uuid, p_friends uuid[])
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

-- Adds a preset a friend shared with you to your own list, as your own copy. The copy
-- keeps who created the preset in the first place.
create function public.add_shared_preset(p_share uuid)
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
  select gp.* into v_source
    from public.preset_shares ps
    join public.game_presets gp on gp.id = ps.preset_id
   where ps.id = p_share and ps.to_id = v_user;
  if not found then
    raise exception 'not_found';
  end if;
  insert into public.game_presets (owner_id, name, game_kind, settings, created_by, money_mode)
  values (v_user, v_source.name, v_source.game_kind, v_source.settings, coalesce(v_source.created_by, v_source.owner_id), v_source.money_mode)
  returning * into v_preset;
  delete from public.preset_shares where id = p_share;
  return v_preset;
end;
$$;

-- Turns down a share (the recipient), or takes it back (the sender).
create function public.dismiss_preset_share(p_share uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  delete from public.preset_shares where id = p_share and v_user in (from_id, to_id);
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

-- Starting a session from a preset: it must be one of yours now, not the group's.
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
    select * into v_preset from public.game_presets where id = p_preset and owner_id = v_user;
    if not found then
      raise exception 'not_found';
    end if;
    v_game := v_preset.game_kind;
    v_settings := v_preset.settings;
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

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.create_preset(text, text, jsonb, text)',
    'public.update_preset(uuid, text, jsonb, text)',
    'public.delete_preset(uuid)',
    'public.share_preset(uuid, uuid[])',
    'public.add_shared_preset(uuid)',
    'public.dismiss_preset_share(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
revoke all on function private.check_preset_name(text) from public;
revoke all on function private.my_preset(uuid) from public;
