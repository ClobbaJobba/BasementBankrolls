-- Game nights: scheduling a game for later (Lucas, 2026-12-23).
--
-- A night is a plan, not a session: when, where, how many seats and the setup to play with.
-- Everyone in the group answers In, Maybe or Out. Starting it makes a normal live session
-- with that setup and seats everyone who's in.
--
-- The waitlist is never stored. People who are in are ranked by when they said so, and the
-- first `seats` of them have a seat. When someone drops out, the next person moves up by
-- themselves.

create table public.game_nights (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  host_id uuid references public.profiles (id) on delete set null,
  starts_at timestamptz not null,
  place text check (length(place) <= 60),
  seats int check (seats between 2 and 50),
  game_kind text not null references public.game_kinds (key),
  settings jsonb not null default '{}'::jsonb,
  preset_id uuid references public.game_presets (id) on delete set null,
  money_mode text not null default 'bank' check (money_mode in ('bank', 'settle')),
  note text check (length(note) <= 300),
  status text not null default 'scheduled' check (status in ('scheduled', 'started', 'cancelled')),
  session_id uuid references public.sessions (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on column public.game_nights.place is 'A short name everyone in the group sees, like "My place". The address is kept apart.';
comment on column public.game_nights.seats is 'How many can play. Null means no limit, so no waitlist.';
create index game_nights_group_idx on public.game_nights (group_id, starts_at);
create index game_nights_host_idx on public.game_nights (host_id);
create index game_nights_preset_idx on public.game_nights (preset_id);
create index game_nights_session_idx on public.game_nights (session_id);

-- The address sits in its own table because who can read it is different: only the host and
-- people with a seat.
create table public.game_night_addresses (
  night_id uuid primary key references public.game_nights (id) on delete cascade,
  address text not null check (length(address) between 1 and 200)
);

create table public.game_night_answers (
  night_id uuid not null references public.game_nights (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  answer text not null check (answer in ('in', 'maybe', 'out')),
  answered_at timestamptz not null default clock_timestamp(),
  primary key (night_id, user_id)
);
comment on column public.game_night_answers.answered_at is 'When they gave this answer. For people who are in, it''s their place in line for a seat.';
create index game_night_answers_user_idx on public.game_night_answers (user_id);

-- Everyone who's in, first come first served. A place past the night's seats is the waitlist.
create function private.night_line(p_night uuid)
returns table (user_id uuid, place int, seated boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select l.user_id, l.place, n.seats is null or l.place <= n.seats
    from (select a.user_id, row_number() over (order by a.answered_at, a.user_id)::int as place
            from public.game_night_answers a
           where a.night_id = p_night and a.answer = 'in') l
    join public.game_nights n on n.id = p_night;
$$;

create function private.is_night_member(p_night uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.game_nights n
      join public.group_members m on m.group_id = n.group_id
     where n.id = p_night and m.user_id = (select auth.uid())
  );
$$;

create function private.can_see_night_address(p_night uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_night_member(p_night)
     and (exists (select 1 from public.game_nights n where n.id = p_night and n.host_id = (select auth.uid()))
          or exists (select 1 from private.night_line(p_night) l where l.user_id = (select auth.uid()) and l.seated));
$$;

alter table public.game_nights enable row level security;
alter table public.game_night_addresses enable row level security;
alter table public.game_night_answers enable row level security;
create policy "members can read their group's nights" on public.game_nights
  for select to authenticated using (private.is_group_member(group_id));
create policy "the host and people with a seat can read the address" on public.game_night_addresses
  for select to authenticated using (private.can_see_night_address(night_id));
create policy "members can read who's coming" on public.game_night_answers
  for select to authenticated using (private.is_night_member(night_id));

do $$
declare
  t text;
begin
  foreach t in array array['game_nights', 'game_night_addresses', 'game_night_answers'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from authenticated', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end;
$$;
alter publication supabase_realtime add table public.game_nights, public.game_night_answers;

-- Scheduling, changing and calling off -----------------------------------------------------

-- Checks and tidies what's shared by scheduling and changing a night, then saves it.
-- p_night null makes a new one. The setup is copied onto the night, so editing or deleting
-- the preset later doesn't change what people said yes to.
create function private.save_game_night(
  p_night uuid, p_group uuid, p_starts_at timestamptz, p_place text, p_address text, p_seats int,
  p_game_kind text, p_settings jsonb, p_preset uuid, p_money_mode text, p_note text
)
returns public.game_nights
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_place text := nullif(trim(coalesce(p_place, '')), '');
  v_address text := nullif(trim(coalesce(p_address, '')), '');
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_game text := p_game_kind;
  v_settings jsonb := coalesce(p_settings, '{}'::jsonb);
  v_mode text := p_money_mode;
  v_preset public.game_presets;
  v_night public.game_nights;
begin
  if p_starts_at is null or p_starts_at < now() then
    raise exception 'night_in_past';
  end if;
  if p_seats is not null and p_seats not between 2 and 50 then
    raise exception 'invalid_seats';
  end if;
  if length(v_place) > 60 or length(v_address) > 200 or length(v_note) > 300 then
    raise exception 'text_too_long';
  end if;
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

  if p_night is null then
    insert into public.game_nights (group_id, host_id, starts_at, place, seats, game_kind, settings, preset_id, money_mode, note)
    values (p_group, v_user, p_starts_at, v_place, p_seats, v_game, v_settings, p_preset, v_mode, v_note)
    returning * into v_night;
  else
    update public.game_nights
       set starts_at = p_starts_at, place = v_place, seats = p_seats, game_kind = v_game, settings = v_settings,
           preset_id = p_preset, money_mode = v_mode, note = v_note
     where id = p_night
    returning * into v_night;
  end if;
  if v_address is null then
    delete from public.game_night_addresses where night_id = v_night.id;
  else
    insert into public.game_night_addresses (night_id, address) values (v_night.id, v_address)
    on conflict (night_id) do update set address = excluded.address;
  end if;
  return v_night;
end;
$$;

-- Whoever may start a game in the group may schedule one. They host it, and they're in.
create function public.schedule_game(
  p_group uuid,
  p_starts_at timestamptz,
  p_place text default null,
  p_address text default null,
  p_seats int default null,
  p_game_kind text default 'poker_cash',
  p_settings jsonb default '{}'::jsonb,
  p_preset uuid default null,
  p_money_mode text default null,
  p_note text default null
)
returns public.game_nights
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_night public.game_nights;
begin
  perform private.check_can_start(p_group);
  v_night := private.save_game_night(null, p_group, p_starts_at, p_place, p_address, p_seats, p_game_kind, p_settings, p_preset, p_money_mode, p_note);
  insert into public.game_night_answers (night_id, user_id, answer) values (v_night.id, v_user, 'in');
  return v_night;
end;
$$;

-- Locks a night that's still on, so two phones can't start or change it at once.
create function private.lock_night(p_night uuid)
returns public.game_nights
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_night public.game_nights;
begin
  perform private.require_user();
  select * into v_night from public.game_nights where id = p_night for update;
  if not found or private.my_group_role(v_night.group_id) is null then
    raise exception 'not_allowed';
  end if;
  if v_night.status <> 'scheduled' then
    raise exception 'night_closed';
  end if;
  return v_night;
end;
$$;

-- The host's to change. Everyone keeps their answer.
create function public.update_game_night(
  p_night uuid,
  p_starts_at timestamptz,
  p_place text default null,
  p_address text default null,
  p_seats int default null,
  p_game_kind text default 'poker_cash',
  p_settings jsonb default '{}'::jsonb,
  p_preset uuid default null,
  p_money_mode text default null,
  p_note text default null
)
returns public.game_nights
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_night public.game_nights := private.lock_night(p_night);
begin
  if v_night.host_id is distinct from auth.uid() then
    raise exception 'not_allowed';
  end if;
  return private.save_game_night(p_night, v_night.group_id, p_starts_at, p_place, p_address, p_seats, p_game_kind, p_settings, p_preset, p_money_mode, p_note);
end;
$$;

-- The host, or the group's owner and admins.
create function private.require_night_manager(p_night public.game_nights)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_night.host_id is distinct from auth.uid()
     and coalesce(private.my_group_role(p_night.group_id), '') not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
end;
$$;

create function public.cancel_game_night(p_night uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_night public.game_nights := private.lock_night(p_night);
begin
  perform private.require_night_manager(v_night);
  update public.game_nights set status = 'cancelled' where id = p_night;
  delete from public.game_night_addresses where night_id = p_night;
end;
$$;

-- Answering and starting -------------------------------------------------------------------

-- Saying In again keeps your place in line; changing your mind and coming back puts you last.
create function public.answer_game_night(p_night uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.lock_night(p_night);
  if p_answer is null or p_answer not in ('in', 'maybe', 'out') then
    raise exception 'invalid_answer';
  end if;
  insert into public.game_night_answers as a (night_id, user_id, answer) values (p_night, auth.uid(), p_answer)
  on conflict (night_id, user_id) do update set answer = excluded.answer, answered_at = clock_timestamp()
    where a.answer <> excluded.answer;
end;
$$;

-- Turns the night into a live session run by whoever starts it, with the night's setup and
-- everyone who has a seat. Whoever starts it without having one hosts without playing, and
-- can still take a seat later. Someone still playing in another game is left out; they can join
-- when they're done.
create function public.start_game_night(p_night uuid)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_night public.game_nights := private.lock_night(p_night);
  v_session public.sessions;
  v_preset uuid;
  v_player uuid;
begin
  perform private.require_night_manager(v_night);
  -- A preset only the host can use can't be named by an admin starting it; the setup is on the night anyway.
  select id into v_preset from public.game_presets
   where id = v_night.preset_id and (owner_id = auth.uid() or group_id = v_night.group_id);
  v_session := public.start_session(
    p_group => v_night.group_id, p_game_kind => v_night.game_kind, p_settings => v_night.settings,
    p_preset => v_preset, p_money_mode => v_night.money_mode,
    p_playing => exists (select 1 from private.night_line(p_night) l where l.seated and l.user_id = auth.uid()));
  for v_player in
    select l.user_id from private.night_line(p_night) l where l.seated and l.user_id <> auth.uid() order by l.place
  loop
    begin
      perform private.add_player(v_session.id, v_player);
    exception when raise_exception then
      if sqlerrm <> 'already_in_live_session' then
        raise;
      end if;
    end;
  end loop;
  update public.game_nights set status = 'started', session_id = v_session.id where id = p_night;
  return v_session;
end;
$$;

-- Reading ----------------------------------------------------------------------------------

-- The nights coming up in your groups (or one group), soonest first, or one night by id. A
-- night that hasn't been started stays for 12 hours past its time, for games that start late.
create function public.my_game_nights(p_group uuid default null, p_night uuid default null)
returns table (
  id uuid, group_id uuid, group_name text, currency text, host_id uuid, host_name text, starts_at timestamptz,
  place text, address text, seats int, game_kind text, settings jsonb, preset_id uuid, preset_name text,
  money_mode text, note text, status text, session_id uuid,
  in_count int, my_answer text, my_place int, can_manage boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.group_id, g.name, g.currency::text, n.host_id, h.display_name, n.starts_at,
         n.place, case when private.can_see_night_address(n.id) then ad.address end, n.seats,
         n.game_kind, n.settings, n.preset_id, pr.name, n.money_mode, n.note, n.status, n.session_id,
         (select count(*)::int from public.game_night_answers a where a.night_id = n.id and a.answer = 'in'),
         mine.answer,
         (select l.place from private.night_line(n.id) l where l.user_id = m.user_id),
         n.host_id is not distinct from m.user_id or m.role in ('owner', 'admin')
    from public.group_members m
    join public.game_nights n on n.group_id = m.group_id
    join public.groups g on g.id = n.group_id
    left join public.profiles h on h.id = n.host_id
    left join public.game_presets pr on pr.id = n.preset_id
    left join public.game_night_addresses ad on ad.night_id = n.id
    left join public.game_night_answers mine on mine.night_id = n.id and mine.user_id = m.user_id
   where m.user_id = auth.uid()
     and (p_group is null or n.group_id = p_group)
     and case when p_night is null
              then n.status = 'scheduled' and n.starts_at > now() - interval '12 hours'
              else n.id = p_night end
   order by n.starts_at, n.created_at;
$$;

-- Everyone in the group with their answer (null for none yet): seats first, then the
-- waitlist in order, maybe, no answer and out.
create function public.game_night_people(p_night uuid)
returns table (user_id uuid, username text, display_name text, avatar_url text, answer text, place int, seated boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.username::text, p.display_name, p.avatar_url, a.answer, l.place, coalesce(l.seated, false)
    from public.game_nights n
    join public.group_members m on m.group_id = n.group_id
    join public.profiles p on p.id = m.user_id
    left join public.game_night_answers a on a.night_id = n.id and a.user_id = m.user_id
    left join private.night_line(p_night) l on l.user_id = m.user_id
   where n.id = p_night and private.is_night_member(p_night)
   order by l.place nulls last,
            case a.answer when 'maybe' then 1 when 'out' then 3 else 2 end,
            p.display_name;
$$;

-- Leaving a group ----------------------------------------------------------------------------

-- However someone leaves (on their own, removed, or deleting their account), their seat goes
-- to the next person, and nights they were hosting are called off with the address removed.
create function private.leave_game_nights()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.game_night_answers a
   using public.game_nights n
   where n.id = a.night_id and n.group_id = old.group_id and n.status = 'scheduled' and a.user_id = old.user_id;
  delete from public.game_night_addresses ad
   using public.game_nights n
   where n.id = ad.night_id and n.group_id = old.group_id and n.host_id = old.user_id;
  update public.game_nights set status = 'cancelled'
   where group_id = old.group_id and host_id = old.user_id and status = 'scheduled';
  return null;
end;
$$;
create trigger leave_game_nights after delete on public.group_members
  for each row execute function private.leave_game_nights();

-- Who can call what ----------------------------------------------------------------------

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.schedule_game(uuid, timestamptz, text, text, int, text, jsonb, uuid, text, text)',
    'public.update_game_night(uuid, timestamptz, text, text, int, text, jsonb, uuid, text, text)',
    'public.cancel_game_night(uuid)',
    'public.answer_game_night(uuid, text)',
    'public.start_game_night(uuid)',
    'public.my_game_nights(uuid, uuid)',
    'public.game_night_people(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array[
    'private.night_line(uuid)',
    'private.save_game_night(uuid, uuid, timestamptz, text, text, int, text, jsonb, uuid, text, text)',
    'private.lock_night(uuid)',
    'private.require_night_manager(public.game_nights)',
    'private.leave_game_nights()',
    'private.is_night_member(uuid)',
    'private.can_see_night_address(uuid)'
  ] loop
    execute format('revoke all on function %s from public', f);
  end loop;
end;
$$;
-- The policies above call these two as the person reading.
grant execute on function private.is_night_member(uuid) to authenticated;
grant execute on function private.can_see_night_address(uuid) to authenticated;
