-- Task 7a: game presets (e.g. "10/20c NLH") to start a session in one tap.
--
-- A preset belongs to a group and a game type. Its game-specific options live in a
-- `settings` JSON object, checked by that game's own validator, so a future game type
-- (blackjack, ...) uses the same table.

create table public.game_presets (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  game_kind text not null default 'poker_cash' references public.game_kinds (key),
  settings jsonb not null default '{}'::jsonb,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index game_presets_group_idx on public.game_presets (group_id);

alter table public.game_presets enable row level security;
create policy "members can read their group's presets" on public.game_presets
  for select to authenticated using (private.is_group_member(group_id));

alter table public.sessions
  add column preset_id uuid references public.game_presets (id) on delete set null;

-- Poker's settings: {variant, smallBlindCents, bigBlindCents, defaultBuyInCents?,
-- minBuyInCents?, maxBuyInCents?}. Mirrors src/games/poker_cash/settings.ts.
create function private.valid_settings_poker_cash(s jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  sb bigint;
  bb bigint;
  dflt bigint;
  mn bigint;
  mx bigint;
begin
  if jsonb_typeof(s) <> 'object' then return false; end if;
  if s = '{}'::jsonb then return true; end if;  -- "custom game": no settings
  if jsonb_typeof(s->'variant') is distinct from 'string' or length(s->>'variant') not between 1 and 20 then
    return false;
  end if;
  begin
    sb := (s->>'smallBlindCents')::bigint;
    bb := (s->>'bigBlindCents')::bigint;
    dflt := (s->>'defaultBuyInCents')::bigint;
    mn := (s->>'minBuyInCents')::bigint;
    mx := (s->>'maxBuyInCents')::bigint;
  exception when others then
    return false;
  end;
  return sb is not null and sb > 0
     and bb is not null and bb >= sb
     and (dflt is null or dflt > 0)
     and (mn is null or mn > 0)
     and (mx is null or mx > 0)
     and (mn is null or mx is null or mx >= mn);
end;
$$;

-- Checks settings with the game's own validator, private.valid_settings_<game>.
-- A game type without a validator only accepts empty settings.
create function private.check_settings(p_game_kind text, p_settings jsonb)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ok boolean;
begin
  if to_regprocedure(format('private.valid_settings_%s(jsonb)', p_game_kind)) is null then
    v_ok := coalesce(p_settings, '{}'::jsonb) = '{}'::jsonb;
  else
    execute format('select private.valid_settings_%s($1)', p_game_kind) into v_ok using coalesce(p_settings, '{}'::jsonb);
  end if;
  if not coalesce(v_ok, false) then
    raise exception 'invalid_settings';
  end if;
end;
$$;

-- Whoever may start sessions in a group may also manage its presets.
create function private.check_can_start(p_group uuid)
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
  if (select session_starters from public.groups where id = p_group) = 'admins'
     and v_role not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
end;
$$;

create function private.check_main_game(p_game_kind text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.game_kinds where key = p_game_kind and not is_side_game) then
    raise exception 'unknown_game';
  end if;
end;
$$;

create function public.create_preset(p_group uuid, p_name text, p_game_kind text, p_settings jsonb)
returns public.game_presets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_preset public.game_presets;
begin
  perform private.require_user();
  perform private.check_can_start(p_group);
  perform private.check_main_game(p_game_kind);
  if p_name is null or length(trim(p_name)) not between 1 and 40 then
    raise exception 'invalid_preset_name';
  end if;
  perform private.check_settings(p_game_kind, p_settings);
  insert into public.game_presets (group_id, name, game_kind, settings, created_by)
  values (p_group, trim(p_name), p_game_kind, p_settings, auth.uid())
  returning * into v_preset;
  return v_preset;
end;
$$;

create function public.update_preset(p_preset uuid, p_name text, p_settings jsonb)
returns public.game_presets
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_preset public.game_presets;
begin
  perform private.require_user();
  select * into v_preset from public.game_presets where id = p_preset;
  if not found then
    raise exception 'not_found';
  end if;
  perform private.check_can_start(v_preset.group_id);
  if p_name is null or length(trim(p_name)) not between 1 and 40 then
    raise exception 'invalid_preset_name';
  end if;
  perform private.check_settings(v_preset.game_kind, p_settings);
  update public.game_presets set name = trim(p_name), settings = p_settings where id = p_preset
  returning * into v_preset;
  return v_preset;
end;
$$;

create function public.delete_preset(p_preset uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_group uuid;
begin
  perform private.require_user();
  select group_id into v_group from public.game_presets where id = p_preset;
  if not found then
    raise exception 'not_found';
  end if;
  perform private.check_can_start(v_group);
  delete from public.game_presets where id = p_preset;
end;
$$;

-- start_session now accepts a preset (its settings are copied onto the session).
drop function public.start_session(uuid, text, jsonb);

create function public.start_session(
  p_group uuid,
  p_game_kind text default 'poker_cash',
  p_settings jsonb default '{}'::jsonb,
  p_preset uuid default null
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
  v_preset public.game_presets;
  v_session public.sessions;
begin
  perform private.check_can_start(p_group);
  if p_preset is not null then
    select * into v_preset from public.game_presets where id = p_preset and group_id = p_group;
    if not found then
      raise exception 'not_found';
    end if;
    v_game := v_preset.game_kind;
    v_settings := v_preset.settings;
  end if;
  perform private.check_main_game(v_game);
  perform private.check_settings(v_game, v_settings);
  insert into public.sessions (group_id, owner_id, game_kind, settings, preset_id)
  values (p_group, v_user, v_game, v_settings, p_preset)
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
    'public.create_preset(uuid, text, text, jsonb)', 'public.update_preset(uuid, text, jsonb)',
    'public.delete_preset(uuid)', 'public.start_session(uuid, text, jsonb, uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
