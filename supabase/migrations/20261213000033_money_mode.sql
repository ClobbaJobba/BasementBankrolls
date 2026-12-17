-- Settle up: how a session's money is handled.
--
--   bank   (default) everyone pays a bank before the game and the bank pays out the
--          cash-outs. That's exactly what the app already records, so nothing changes.
--   settle there's no bank; losers pay winners directly afterwards. The app works out
--          the fewest payments from session_results (on the phone, no new table).
--
-- It isn't game-specific, so it's a column rather than part of a game's settings JSON.
-- Presets remember it too, so "Friday NLH" can always be a bank game.

alter table public.sessions
  add column money_mode text not null default 'bank' check (money_mode in ('bank', 'settle'));
alter table public.game_presets
  add column money_mode text not null default 'bank' check (money_mode in ('bank', 'settle'));

create function private.check_money_mode(p_mode text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_mode is null or p_mode not in ('bank', 'settle') then
    raise exception 'invalid_money_mode';
  end if;
end;
$$;

-- start_session takes the money mode. Left out, it comes from the preset, else bank.
drop function public.start_session(uuid, text, jsonb, uuid);

create function public.start_session(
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
    select * into v_preset from public.game_presets where id = p_preset and group_id = p_group;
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

-- Presets take the money mode too (default bank, so existing callers keep working).
drop function public.create_preset(uuid, text, text, jsonb);

create function public.create_preset(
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
  v_preset public.game_presets;
begin
  perform private.require_user();
  perform private.check_can_start(p_group);
  perform private.check_main_game(p_game_kind);
  if p_name is null or length(trim(p_name)) not between 1 and 40 then
    raise exception 'invalid_preset_name';
  end if;
  perform private.check_settings(p_game_kind, p_settings);
  perform private.check_money_mode(p_money_mode);
  insert into public.game_presets (group_id, name, game_kind, settings, created_by, money_mode)
  values (p_group, trim(p_name), p_game_kind, p_settings, auth.uid(), p_money_mode)
  returning * into v_preset;
  return v_preset;
end;
$$;

-- Left out, editing a preset keeps its money mode.
drop function public.update_preset(uuid, text, jsonb);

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
  v_preset public.game_presets;
  v_mode text;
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
  v_mode := coalesce(p_money_mode, v_preset.money_mode);
  perform private.check_money_mode(v_mode);
  update public.game_presets set name = trim(p_name), settings = p_settings, money_mode = v_mode where id = p_preset
  returning * into v_preset;
  return v_preset;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.start_session(uuid, text, jsonb, uuid, text)',
    'public.create_preset(uuid, text, text, jsonb, text)',
    'public.update_preset(uuid, text, jsonb, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
