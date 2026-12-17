-- Saved chip stacks (Lucas, 2026-12-17). The chip tool keeps your chip stacks, like
-- presets: a name and a list of chips {color, valueCents, standardCount?} (checked by
-- private.valid_poker_chips). When you start a session you can pick one, and the session
-- plays with those chips. Everyone starts with a few stacks the app provides; for now,
-- a $20 buy-in. They're ordinary rows, so you can edit or delete them. Stacks can be
-- shared with friends exactly like presets: a friend who adds one gets their own copy,
-- which remembers who created it (created_by), for "Created by Alice".

create table public.chip_stacks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  chips jsonb not null,
  -- Who first made it; null for the app's starter stacks (and if they delete their account).
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index chip_stacks_owner_idx on public.chip_stacks (owner_id);

-- A stack you've sent a friend that they haven't added or dismissed yet.
create table public.chip_stack_shares (
  id uuid primary key default gen_random_uuid(),
  stack_id uuid not null references public.chip_stacks (id) on delete cascade,
  from_id uuid not null references public.profiles (id) on delete cascade,
  to_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (stack_id, to_id),
  check (from_id <> to_id)
);
create index chip_stack_shares_to_idx on public.chip_stack_shares (to_id);

alter table public.chip_stacks enable row level security;
alter table public.chip_stack_shares enable row level security;
create policy chip_stack_shares_select on public.chip_stack_shares
  for select to authenticated using ((select auth.uid()) in (from_id, to_id));

-- Your own stacks, and stacks a friend has shared with you (to see what you'd add).
create function private.can_read_chip_stack(p_stack uuid, p_owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_owner = auth.uid()
      or exists (select 1 from public.chip_stack_shares s where s.stack_id = p_stack and s.to_id = auth.uid());
$$;
revoke all on function private.can_read_chip_stack(uuid, uuid) from public;
grant execute on function private.can_read_chip_stack(uuid, uuid) to authenticated;
create policy chip_stacks_select on public.chip_stacks
  for select to authenticated using (private.can_read_chip_stack(id, owner_id));

grant select on public.chip_stacks, public.chip_stack_shares to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.chip_stacks, public.chip_stack_shares from authenticated;
revoke all on public.chip_stacks, public.chip_stack_shares from anon;

create function private.check_chip_stack(p_name text, p_chips jsonb)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_name is null or length(trim(p_name)) not between 1 and 40 then
    raise exception 'invalid_stack_name';
  end if;
  if p_chips is null or jsonb_typeof(p_chips) <> 'array' or jsonb_array_length(p_chips) = 0
     or not private.valid_poker_chips(p_chips) then
    raise exception 'invalid_chips';
  end if;
end;
$$;

-- The stacks every player starts with.
create function private.add_starter_chip_stacks(p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.chip_stacks (owner_id, name, chips) values (p_user, '$20 buy-in', '[
    {"color": "white", "valueCents": 10, "standardCount": 10},
    {"color": "black", "valueCents": 20, "standardCount": 10},
    {"color": "red", "valueCents": 50, "standardCount": 8},
    {"color": "blue", "valueCents": 100, "standardCount": 8},
    {"color": "green", "valueCents": 500, "standardCount": 1}
  ]'::jsonb);
$$;
revoke all on function private.add_starter_chip_stacks(uuid) from public;

create function private.on_profile_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.add_starter_chip_stacks(new.id);
  return new;
end;
$$;
create trigger profiles_starter_chip_stacks after insert on public.profiles
  for each row execute function private.on_profile_created();

select private.add_starter_chip_stacks(id) from public.profiles where deleted_at is null;

create function public.save_chip_stack(p_stack uuid, p_name text, p_chips jsonb)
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
    insert into public.chip_stacks (owner_id, name, chips, created_by) values (v_user, trim(p_name), p_chips, v_user)
    returning * into v_stack;
  else
    update public.chip_stacks set name = trim(p_name), chips = p_chips where id = p_stack and owner_id = v_user
    returning * into v_stack;
    if not found then
      raise exception 'not_found';
    end if;
  end if;
  return v_stack;
end;
$$;

create function public.delete_chip_stack(p_stack uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.chip_stacks where id = p_stack and owner_id = private.require_user();
  -- (Friends who already added it keep their copy; shares not yet added are withdrawn.)
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

-- Sharing with friends, like presets ------------------------------------------------

-- Sends one of your stacks to some of your friends. Returns how many new shares were made.
create function public.share_chip_stack(p_stack uuid, p_friends uuid[])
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
  if not exists (select 1 from public.chip_stacks where id = p_stack and owner_id = v_user) then
    raise exception 'not_found';
  end if;
  if p_friends is null or cardinality(p_friends) = 0 then
    raise exception 'invalid_user';
  end if;
  foreach v_friend in array p_friends loop
    perform private.other_user(v_friend);
    if not private.are_friends(v_user, v_friend) then
      raise exception 'not_friends';
    end if;
    insert into public.chip_stack_shares (stack_id, from_id, to_id)
    values (p_stack, v_user, v_friend)
    on conflict (stack_id, to_id) do nothing;
    get diagnostics v_rows = row_count;
    v_count := v_count + v_rows;
  end loop;
  return v_count;
end;
$$;

-- Adds a stack a friend shared with you to your own list, as your own copy. The copy keeps
-- who created it; a starter stack someone passed on counts as theirs.
create function public.add_shared_chip_stack(p_share uuid)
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
  select cs.* into v_source
    from public.chip_stack_shares s
    join public.chip_stacks cs on cs.id = s.stack_id
   where s.id = p_share and s.to_id = v_user;
  if not found then
    raise exception 'not_found';
  end if;
  insert into public.chip_stacks (owner_id, name, chips, created_by)
  values (v_user, v_source.name, v_source.chips, coalesce(v_source.created_by, v_source.owner_id))
  returning * into v_stack;
  delete from public.chip_stack_shares where id = p_share;
  return v_stack;
end;
$$;

-- Turns down a share (the recipient), or takes it back (the sender).
create function public.dismiss_chip_stack_share(p_share uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
begin
  delete from public.chip_stack_shares where id = p_share and v_user in (from_id, to_id);
  if not found then
    raise exception 'not_found';
  end if;
end;
$$;

-- A session can play with chips and no fixed stakes: settings that are only {chips}.
create or replace function private.valid_settings_poker_cash(s jsonb)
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
  if (s - 'chips') = '{}'::jsonb then return private.valid_poker_chips(s->'chips'); end if;  -- custom game with chips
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
     and (mn is null or mx is null or mx >= mn)
     and (not s ? 'chips' or private.valid_poker_chips(s->'chips'));
end;
$$;

-- Starting a session: with a preset and settings both given, the settings win (the app
-- sends the preset's settings with a chosen chip stack swapped in). The preset is still
-- remembered for the session's name.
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

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.save_chip_stack(uuid, text, jsonb)', 'public.delete_chip_stack(uuid)',
    'public.share_chip_stack(uuid, uuid[])', 'public.add_shared_chip_stack(uuid)', 'public.dismiss_chip_stack_share(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
