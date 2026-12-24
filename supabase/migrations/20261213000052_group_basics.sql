-- Group basics for hosts (Lucas, 2026-12-23).
--  1. House rules and a bank differences note on a group's bio, for owners and admins to
--     write and everyone to read, including whoever asks to join.
--  2. Remove a member, with the choice of not letting them back in.
--  3. Leave a live session you joined by mistake, or have the host take an empty seat away.
--  4. Buy-in limits that count: a player can't go past them, the host can.

-- 1. House rules and bank differences --------------------------------------------------

alter table public.groups
  add column house_rules text check (house_rules is null or length(house_rules) <= 2000),
  add column bank_difference_note text check (bank_difference_note is null or length(bank_difference_note) <= 500);
comment on column public.groups.house_rules is 'The group''s own rules, shown in its bio.';
comment on column public.groups.bank_difference_note is 'What this group does when the bank and the cash-outs don''t match, shown in its bio.';

-- Sets both texts at once. Blank text clears one. Owners and admins only.
create function public.set_group_rules(p_group uuid, p_house_rules text, p_bank_difference_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rules text := nullif(trim(coalesce(p_house_rules, '')), '');
  v_note text := nullif(trim(coalesce(p_bank_difference_note, '')), '');
begin
  perform private.require_user();
  if coalesce(private.my_group_role(p_group), '') not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
  if length(v_rules) > 2000 or length(v_note) > 500 then
    raise exception 'rules_too_long';
  end if;
  update public.groups set house_rules = v_rules, bank_difference_note = v_note where id = p_group;
end;
$$;

-- 2. Removing a member -----------------------------------------------------------------

-- People a group won't let back in. Nobody reads this directly (there's no policy): owners
-- and admins see it through list_group_bans, and the person is never told.
create table public.group_bans (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_bans_user_idx on public.group_bans (user_id);
alter table public.group_bans enable row level security;
grant select on public.group_bans to authenticated;
grant all on public.group_bans to service_role;
revoke insert, update, delete, truncate, references, trigger on public.group_bans from authenticated;
revoke all on public.group_bans from anon;

-- The owner can remove anyone else; an admin can remove members, not other admins. Their
-- seats and results stay in the group's history. Someone in the middle of a session there,
-- or running one, has to finish it first, so a table is never left without its numbers.
create function public.remove_group_member(p_group uuid, p_user uuid, p_ban boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_mine text := coalesce(private.my_group_role(p_group), '');
  v_theirs text;
begin
  if v_mine not in ('owner', 'admin') then
    raise exception 'not_allowed';
  end if;
  select role into v_theirs from public.group_members where group_id = p_group and user_id = p_user for update;
  if not found then
    raise exception 'not_a_member';
  end if;
  if p_user = v_me or v_theirs = 'owner' or (v_mine = 'admin' and v_theirs <> 'member') then
    raise exception 'not_allowed';
  end if;
  if exists (
       select 1 from public.sessions s
        where s.group_id = p_group and s.status = 'live'
          and (s.owner_id = p_user
               or exists (select 1 from public.session_players sp where sp.session_id = s.id and sp.user_id = p_user and sp.is_live))
     ) then
    raise exception 'member_in_live_session';
  end if;
  delete from public.group_members where group_id = p_group and user_id = p_user;
  delete from public.group_join_requests where group_id = p_group and user_id = p_user;
  if coalesce(p_ban, false) then
    insert into public.group_bans (group_id, user_id, created_by) values (p_group, p_user, v_me)
    on conflict do nothing;
  end if;
end;
$$;

-- Who the group won't let back in, newest first. Owners and admins only.
create function public.list_group_bans(p_group uuid)
returns table (user_id uuid, username text, display_name text, avatar_url text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  perform private.require_group_manager(p_group);
  return query
    select p.id, p.username::text, p.display_name, p.avatar_url
      from public.group_bans b
      join public.profiles p on p.id = b.user_id and p.deleted_at is null
     where b.group_id = p_group
     order by b.created_at desc;
end;
$$;

-- Lets someone ask to join again. It doesn't add them back.
create function public.lift_group_ban(p_group uuid, p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  perform private.require_group_manager(p_group);
  delete from public.group_bans where group_id = p_group and user_id = p_user;
end;
$$;

-- Same as before, plus: someone who was removed for good gets the same answer as a bad
-- code, and the group's rules come back with the answer so they can be read while waiting.
drop function public.request_to_join(text);
create function public.request_to_join(p_token text)
returns table (group_id uuid, group_name text, status text, house_rules text, bank_difference_note text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := private.require_user();
  v_group public.groups;
begin
  select * into v_group from public.groups g
   where upper(g.invite_token) = private.clean_invite_code(p_token) and not g.is_personal;
  if not found then
    raise exception 'invalid_invite';
  end if;
  if exists (select 1 from public.group_members m where m.group_id = v_group.id and m.user_id = v_user) then
    return query select v_group.id, v_group.name, 'member'::text, v_group.house_rules, v_group.bank_difference_note;
    return;
  end if;
  if exists (select 1 from public.blocks where blocker_id = v_group.owner_id and blocked_id = v_user)
     or exists (select 1 from public.group_bans b where b.group_id = v_group.id and b.user_id = v_user) then
    raise exception 'invalid_invite';  -- same message as a bad code, so the block isn't revealed
  end if;
  insert into public.group_join_requests (group_id, user_id) values (v_group.id, v_user)
  on conflict do nothing;
  return query select v_group.id, v_group.name, 'requested'::text, v_group.house_rules, v_group.bank_difference_note;
end;
$$;

-- Same as before, plus: adding someone by username lets them back in for good.
create or replace function public.add_group_member(p_group uuid, p_username text)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_profile public.profiles;
begin
  perform private.require_group_manager(p_group);
  select * into v_profile from public.profiles
   where lower(username::text) = lower(trim(p_username)) and deleted_at is null;  -- usernames ignore case
  if not found or private.blocked_between(v_me, v_profile.id) then
    raise exception 'invalid_user';
  end if;
  insert into public.group_members (group_id, user_id, role) values (p_group, v_profile.id, 'member')
  on conflict do nothing;
  delete from public.group_join_requests where group_id = p_group and user_id = v_profile.id;
  delete from public.group_bans where group_id = p_group and user_id = v_profile.id;
  return v_profile;
end;
$$;

-- 3. Leaving a session, or taking an empty seat away -------------------------------------

-- A game says whether a seat has anything on it with private.seat_used_<kind>(player).
create function private.seat_used_poker_cash(p_player uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.buy_ins where player_id = p_player);
$$;

-- Takes a seat out of a live session: your own, or anyone's if you're the host. Only while
-- nothing is on it (no buy-ins, no cash-out). The host's own seat stays while they run the
-- session; they hand it over first.
create function public.remove_seat(p_player uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_session public.sessions;
  v_player public.session_players;
  v_kind text;
  v_used boolean;
begin
  v_session := private.player_session(p_player);  -- locks the session, so a buy-in can't slip in
  select * into v_player from public.session_players where id = p_player;
  if not found then
    raise exception 'not_in_session';
  end if;
  if v_session.owner_id is distinct from v_me and v_player.user_id is distinct from v_me then
    raise exception 'not_allowed';
  end if;
  if v_session.status <> 'live' then
    raise exception 'session_ended';
  end if;
  if v_player.user_id = v_session.owner_id then
    raise exception 'host_cannot_leave';
  end if;
  if v_player.cash_out_cents is not null then
    raise exception 'seat_in_use';
  end if;
  for v_kind in select private.session_game_kinds(v_session.id) loop
    if to_regprocedure(format('private.seat_used_%s(uuid)', v_kind)) is not null then
      execute format('select private.seat_used_%s($1)', v_kind) into v_used using p_player;
      if v_used then
        raise exception 'seat_in_use';
      end if;
    end if;
  end loop;
  delete from public.session_players where id = p_player;
  -- Phones listening to a session don't hear about deleted rows, so touch the session too.
  update public.sessions set status = status where id = v_session.id;
end;
$$;

-- 4. Buy-in limits ---------------------------------------------------------------------

-- Same as before, plus the session's limits for anyone but the host: the most applies to
-- every buy-in, the least only to a player's first, so small top-ups still work.
create or replace function public.add_buy_in(p_player uuid, p_amount_cents bigint, p_chip_counts jsonb default null)
returns public.buy_ins
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_buy_in public.buy_ins;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_edit_player(v_session, p_player);
  perform private.require_game(v_session, 'poker_cash');
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'invalid_amount';
  end if;
  if v_session.owner_id is distinct from auth.uid() then
    if p_amount_cents > (v_session.settings ->> 'maxBuyInCents')::bigint then
      raise exception 'buy_in_above_max';
    end if;
    if p_amount_cents < (v_session.settings ->> 'minBuyInCents')::bigint
       and not exists (select 1 from public.buy_ins where player_id = p_player) then
      raise exception 'buy_in_below_min';
    end if;
  end if;
  perform private.check_chip_counts(v_session, p_chip_counts, p_amount_cents);
  insert into public.buy_ins (session_id, player_id, amount_cents, entered_by, approved, chip_counts)
  values (v_session.id, p_player, p_amount_cents, auth.uid(), v_session.owner_id = auth.uid(), p_chip_counts)
  returning * into v_buy_in;
  perform private.after_session_edit(v_session);
  return v_buy_in;
end;
$$;

-- Who can call what ----------------------------------------------------------------------

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.set_group_rules(uuid, text, text)',
    'public.remove_group_member(uuid, uuid, boolean)',
    'public.list_group_bans(uuid)',
    'public.lift_group_ban(uuid, uuid)',
    'public.request_to_join(text)',
    'public.remove_seat(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
revoke all on function private.seat_used_poker_cash(uuid) from public;
