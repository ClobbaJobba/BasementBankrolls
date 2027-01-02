-- Guest seats (Lucas, 2027-01-02): holding a seat on a game night for a friend without an account.
--
-- Anyone who's in can hold one, and so can whoever runs the night (the host, or the group's owner
-- and admins). A guest stands in the same line as everyone else, by when the seat was held, so
-- they count towards the seats and wait when it's full. Whoever held the seat can let it go, and
-- so can whoever runs the night. When a player drops out, the guests they were bringing go too.
-- Starting the night seats the guests with everyone else.

create table public.game_night_guests (
  night_id uuid not null references public.game_nights (id) on delete cascade,
  guest_id uuid not null references public.group_guests (id) on delete cascade,
  held_by uuid not null references public.profiles (id) on delete cascade,
  held_at timestamptz not null default clock_timestamp(),
  primary key (night_id, guest_id)
);
comment on column public.game_night_guests.held_at is 'The guest''s place in line for a seat, like answered_at for people with accounts.';
create index game_night_guests_guest_idx on public.game_night_guests (guest_id);
create index game_night_guests_held_by_idx on public.game_night_guests (held_by);

alter table public.game_night_guests enable row level security;
create policy "members can read which guests are coming" on public.game_night_guests
  for select to authenticated using (private.is_night_member(night_id));
grant select on public.game_night_guests to authenticated;
grant all on public.game_night_guests to service_role;
revoke insert, update, delete, truncate, references, trigger on public.game_night_guests from authenticated;
revoke all on public.game_night_guests from anon;
alter publication supabase_realtime add table public.game_night_guests;

-- The line -----------------------------------------------------------------------------------

-- Everyone who's in, guests included, first come first served. A row has a user_id or a guest_id.
drop function private.night_line(uuid);
create function private.night_line(p_night uuid)
returns table (user_id uuid, guest_id uuid, held_by uuid, since timestamptz, place int, seated boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select l.user_id, l.guest_id, l.held_by, l.since, l.place, n.seats is null or l.place <= n.seats
    from (select e.*, row_number() over (order by e.since, coalesce(e.user_id, e.guest_id))::int as place
            from (select a.user_id, null::uuid as guest_id, null::uuid as held_by, a.answered_at as since
                    from public.game_night_answers a
                   where a.night_id = p_night and a.answer = 'in'
                  union all
                  select null, g.guest_id, g.held_by, g.held_at
                    from public.game_night_guests g
                   where g.night_id = p_night) e) l
    join public.game_nights n on n.id = p_night;
$$;

-- Holding a seat and letting it go --------------------------------------------------------------

-- A guest who's already coming stays as they are, so two people can't bring the same one.
create function public.hold_night_seat(p_night uuid, p_guest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_night public.game_nights := private.lock_night(p_night);
begin
  if not exists (select 1 from public.game_night_answers where night_id = p_night and user_id = auth.uid() and answer = 'in') then
    perform private.require_night_manager(v_night);
  end if;
  if not exists (select 1 from public.group_guests where id = p_guest and group_id = v_night.group_id) then
    raise exception 'not_found';
  end if;
  insert into public.game_night_guests (night_id, guest_id, held_by) values (p_night, p_guest, auth.uid())
  on conflict do nothing;
end;
$$;

create function public.release_night_seat(p_night uuid, p_guest uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_night public.game_nights := private.lock_night(p_night);
begin
  if not exists (select 1 from public.game_night_guests where night_id = p_night and guest_id = p_guest and held_by = auth.uid()) then
    perform private.require_night_manager(v_night);
  end if;
  delete from public.game_night_guests where night_id = p_night and guest_id = p_guest;
end;
$$;

-- Lets go of every seat someone held on a night. Last in line first and one at a time, so each
-- seat that opens is offered to the next person waiting and never to a guest about to go.
create function private.release_held_seats(p_night uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_guest uuid;
begin
  for v_guest in
    select guest_id from public.game_night_guests where night_id = p_night and held_by = p_user order by held_at desc, guest_id desc
  loop
    delete from public.game_night_guests where night_id = p_night and guest_id = v_guest;
  end loop;
end;
$$;

-- Same as before, and a player who drops out takes the guests they were bringing with them. The
-- host can run the night without playing, so their guests stay.
create or replace function public.answer_game_night(p_night uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_night public.game_nights := private.lock_night(p_night);
begin
  if p_answer is null or p_answer not in ('in', 'maybe', 'out') then
    raise exception 'invalid_answer';
  end if;
  if p_answer <> 'in' and v_night.host_id is distinct from auth.uid() then
    perform private.release_held_seats(p_night, auth.uid());
  end if;
  insert into public.game_night_answers as a (night_id, user_id, answer) values (p_night, auth.uid(), p_answer)
  on conflict (night_id, user_id) do update set answer = excluded.answer, answered_at = clock_timestamp()
    where a.answer <> excluded.answer;
end;
$$;

-- Same as before, and the seats they were holding go too.
create or replace function private.leave_game_nights()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.release_held_seats(n.id, old.user_id)
     from public.game_nights n
    where n.group_id = old.group_id and n.status = 'scheduled';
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

-- Starting ------------------------------------------------------------------------------------

-- Same as before, with the guests who have a seat. A guest still playing in another game is left
-- out, like anyone else.
create or replace function public.start_game_night(p_night uuid)
returns public.sessions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_night public.game_nights := private.lock_night(p_night);
  v_session public.sessions;
  v_preset uuid;
  v_player record;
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
    select l.user_id, l.guest_id from private.night_line(p_night) l
     where l.seated and l.user_id is distinct from auth.uid() order by l.place
  loop
    begin
      if v_player.guest_id is not null then
        perform public.add_guest_to_session(v_session.id, v_player.guest_id);
      else
        perform private.add_player(v_session.id, v_player.user_id);
      end if;
    exception when raise_exception then
      if sqlerrm not in ('already_in_live_session', 'guest_in_live_session') then
        raise;
      end if;
    end;
  end loop;
  update public.game_nights set status = 'started', session_id = v_session.id where id = p_night;
  return v_session;
end;
$$;

-- Reading -------------------------------------------------------------------------------------

-- Same as before, with guests in in_count.
create or replace function public.my_game_nights(p_group uuid default null, p_night uuid default null)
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
         (select count(*)::int from private.night_line(n.id)),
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

-- Same as before, with the guests in their places. A guest has a guest_id and who's bringing them
-- instead of a user_id and username.
drop function public.game_night_people(uuid);
create function public.game_night_people(p_night uuid)
returns table (
  user_id uuid, username text, display_name text, avatar_url text, answer text, place int, seated boolean,
  guest_id uuid, held_by uuid, held_by_name text
)
language sql
stable
security definer
set search_path = ''
as $$
  select w.user_id, w.username, w.display_name, w.avatar_url, w.answer, w.place, w.seated, w.guest_id, w.held_by, w.held_by_name
    from (select p.id as user_id, p.username::text as username, p.display_name, p.avatar_url, a.answer, l.place,
                 coalesce(l.seated, false) as seated, null::uuid as guest_id, null::uuid as held_by, null::text as held_by_name
            from public.game_nights n
            join public.group_members m on m.group_id = n.group_id
            join public.profiles p on p.id = m.user_id
            left join public.game_night_answers a on a.night_id = n.id and a.user_id = m.user_id
            left join private.night_line(p_night) l on l.user_id = m.user_id
           where n.id = p_night
          union all
          select null, null, g.display_name, null, 'in', l.place, l.seated, l.guest_id, l.held_by, h.display_name
            from private.night_line(p_night) l
            join public.group_guests g on g.id = l.guest_id
            join public.profiles h on h.id = l.held_by) w
   where private.is_night_member(p_night)
   order by w.place nulls last,
            case w.answer when 'maybe' then 1 when 'out' then 3 else 2 end,
            w.display_name;
$$;

-- A guest who gets an account -----------------------------------------------------------------

-- Same as before, and on nights still to come the account takes over the guest's place in line,
-- unless they've already answered for themselves.
create or replace function public.merge_guest(p_guest uuid, p_user uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_guest public.group_guests;
  v_name text;
  v_count int;
  v_clash text;
begin
  perform private.require_user();
  select * into v_guest from public.group_guests where id = p_guest for update;
  if not found then
    raise exception 'not_found';
  end if;
  if private.my_group_role(v_guest.group_id) not in ('owner', 'admin')
     or private.my_group_role(v_guest.group_id) is null then
    raise exception 'not_allowed';
  end if;
  if not exists (select 1 from public.group_members where group_id = v_guest.group_id and user_id = p_user) then
    raise exception 'not_member';
  end if;
  if exists (select 1 from public.session_players where guest_id = p_guest and is_live) then
    raise exception 'guest_in_live_session';
  end if;
  select string_agg(coalesce(s.name, to_char(s.started_at, 'Mon DD')), ', ' order by s.started_at) into v_clash
    from public.session_players g
    join public.session_players u on u.session_id = g.session_id and u.user_id = p_user
    join public.sessions s on s.id = g.session_id
   where g.guest_id = p_guest;
  if v_clash is not null then
    raise exception 'both_in_session' using detail = v_clash;
  end if;
  select display_name into v_name from public.profiles where id = p_user;
  update public.session_players
     set user_id = p_user, guest_id = null, display_name = v_name
   where guest_id = p_guest;
  get diagnostics v_count = row_count;
  insert into public.game_night_answers (night_id, user_id, answer, answered_at)
  select h.night_id, p_user, 'in', h.held_at
    from public.game_night_guests h join public.game_nights n on n.id = h.night_id
   where h.guest_id = p_guest and n.status = 'scheduled'
  on conflict (night_id, user_id) do nothing;
  delete from public.group_guests where id = p_guest;
  return v_count;
end;
$$;

-- Notifications ---------------------------------------------------------------------------------

-- Same as before, counting guests in the line: a guest's seat can be the one that opens, and when
-- a guest moves up, whoever is bringing them hears about it.
create or replace function private.notify_open_seat()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_night public.game_nights;
  v_since timestamptz := coalesce(v_old ->> 'answered_at', v_old ->> 'held_at')::timestamptz;
  v_id uuid := coalesce(v_old ->> 'user_id', v_old ->> 'guest_id')::uuid;
  v_ahead int;
  v_next record;
  v_guest text;
begin
  if tg_op = 'UPDATE' and to_jsonb(new) ->> 'answer' = 'in' then
    return null;
  end if;
  -- A guest merged into an account: the account has their place, so nobody moved up.
  if v_old ? 'guest_id' and not exists (select 1 from public.group_guests where id = v_id) then
    return null;
  end if;
  select * into v_night from public.game_nights where id = old.night_id;
  if not found or v_night.status <> 'scheduled' or v_night.seats is null or v_night.starts_at < now() then
    return null;
  end if;
  select count(*) into v_ahead from private.night_line(old.night_id) l
   where (l.since, coalesce(l.user_id, l.guest_id)) < (v_since, v_id);
  if v_ahead >= v_night.seats then
    return null;
  end if;
  select * into v_next from private.night_line(old.night_id) l where l.place = v_night.seats;
  if not found then
    return null;
  end if;
  if v_next.guest_id is not null then
    select display_name into v_guest from public.group_guests where id = v_next.guest_id;
  end if;
  perform private.notify(array[coalesce(v_next.user_id, v_next.held_by)], 'nights',
    case when v_guest is null then format('You''ve got a seat: %s', private.group_name(v_night.group_id))
         else format('%s has a seat: %s', v_guest, private.group_name(v_night.group_id)) end,
    case when v_guest is null then 'Someone dropped out, so you''re in for {when}.'
         else 'Someone dropped out, so your guest is in for {when}.' end,
    format('/night/%s', v_night.id), v_night.starts_at);
  return null;
end;
$$;
create trigger notify_open_seat after delete on public.game_night_guests
  for each row execute function private.notify_open_seat();

-- Who can call what ------------------------------------------------------------------------------

do $$
declare
  f text;
begin
  foreach f in array array['public.hold_night_seat(uuid, uuid)', 'public.release_night_seat(uuid, uuid)', 'public.game_night_people(uuid)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['private.night_line(uuid)', 'private.release_held_seats(uuid, uuid)'] loop
    execute format('revoke all on function %s from public', f);
  end loop;
end;
$$;
