-- The bank (Lucas, 2026-12-23).
--  1. How each buy-in was paid: cash, app or owed. The player, the host and co-hosts see it.
--  2. The cash the bank started with, for the host and co-hosts only.
--  3. A history of changed numbers that everyone in the session can read.
--  4. A session whose numbers don't add up can be ended once the host confirms it. The
--     difference goes in the history and nobody's result changes; what happens to the money
--     is up to the group (groups.bank_difference_note).
--  5. Everyone's cash-out entered at once, to close the table.

-- 1. How a buy-in was paid -------------------------------------------------------------------

-- In its own table because everyone in the group can read buy_ins, and who owes money
-- isn't everyone's business.
create table public.buy_in_payments (
  buy_in_id uuid primary key references public.buy_ins (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  player_id uuid not null references public.session_players (id) on delete cascade,
  paid_by text not null check (paid_by in ('cash', 'app', 'owed')),
  created_at timestamptz not null default now()
);
create index buy_in_payments_session_idx on public.buy_in_payments (session_id);
create index buy_in_payments_player_idx on public.buy_in_payments (player_id);
alter table public.buy_in_payments enable row level security;

-- 2. The bank's starting cash ------------------------------------------------------------------

create table public.session_banks (
  session_id uuid primary key references public.sessions (id) on delete cascade,
  float_cents bigint not null check (float_cents >= 0),
  updated_at timestamptz not null default now()
);
alter table public.session_banks enable row level security;

create function private.runs_session_id(p_session uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.sessions s where s.id = p_session and private.runs_session(s));
$$;
create function private.is_my_seat(p_player uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.session_players where id = p_player and user_id = auth.uid());
$$;
revoke all on function private.runs_session_id(uuid) from public;
revoke all on function private.is_my_seat(uuid) from public;
grant execute on function private.runs_session_id(uuid) to authenticated;
grant execute on function private.is_my_seat(uuid) to authenticated;

create policy "the player and the hosts see how a buy-in was paid" on public.buy_in_payments
  for select to authenticated using (private.is_my_seat(player_id) or private.runs_session_id(session_id));
create policy "whoever runs the session sees its bank" on public.session_banks
  for select to authenticated using (private.runs_session_id(session_id));

-- 3. Changed numbers ---------------------------------------------------------------------------

create table public.poker_edits (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  -- Whose number changed; null for the whole table (ended_with_difference).
  player_id uuid references public.session_players (id) on delete cascade,
  kind text not null check (kind in ('buy_in_removed', 'cash_out_changed', 'ended_with_difference')),
  old_cents bigint,
  new_cents bigint,
  edited_by uuid references public.profiles (id) on delete set null,
  -- Kept so the history still reads right if the account is deleted.
  edited_by_name text not null,
  created_at timestamptz not null default now()
);
comment on column public.poker_edits.new_cents is 'The new amount, or for ended_with_difference, cash-outs minus buy-ins (negative: the cash-outs were less).';
create index poker_edits_session_idx on public.poker_edits (session_id);
alter table public.poker_edits enable row level security;
create policy "members can read their sessions' edits" on public.poker_edits
  for select to authenticated using (private.is_session_member(session_id));

create function private.log_poker_edit(p_session uuid, p_player uuid, p_kind text, p_old bigint, p_new bigint)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.poker_edits (session_id, player_id, kind, old_cents, new_cents, edited_by, edited_by_name)
  select p_session, p_player, p_kind, p_old, p_new, p.id, p.display_name from public.profiles p where p.id = auth.uid();
$$;
revoke all on function private.log_poker_edit(uuid, uuid, text, bigint, bigint) from public;

do $$
declare
  t text;
begin
  foreach t in array array['buy_in_payments', 'session_banks', 'poker_edits'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from authenticated', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('alter publication supabase_realtime add table public.%I', t);
  end loop;
end;
$$;

-- Functions ------------------------------------------------------------------------------------

create function private.check_paid_by(p_paid_by text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_paid_by is not null and p_paid_by not in ('cash', 'app', 'owed') then
    raise exception 'invalid_paid_by';
  end if;
end;
$$;
revoke all on function private.check_paid_by(text) from public;

-- Same as before, plus how it was paid (left out: not recorded).
drop function public.add_buy_in(uuid, bigint, jsonb);
create function public.add_buy_in(p_player uuid, p_amount_cents bigint, p_chip_counts jsonb default null, p_paid_by text default null)
returns public.buy_ins
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_buy_in public.buy_ins;
  v_approves boolean;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_edit_player(v_session, p_player);
  perform private.require_game(v_session, 'poker_cash');
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'invalid_amount';
  end if;
  perform private.check_paid_by(p_paid_by);
  v_approves := private.can_approve_seat(v_session, p_player);
  if not v_approves then
    if p_amount_cents > (v_session.settings ->> 'maxBuyInCents')::bigint then
      raise exception 'buy_in_above_max';
    end if;
    if p_amount_cents < (v_session.settings ->> 'minBuyInCents')::bigint
       and not exists (select 1 from public.buy_ins where player_id = p_player) then
      raise exception 'buy_in_below_min';
    end if;
  end if;
  perform private.check_chip_counts(v_session, p_chip_counts, p_amount_cents);
  insert into public.buy_ins (session_id, player_id, amount_cents, entered_by, approved, approved_by, chip_counts)
  values (v_session.id, p_player, p_amount_cents, auth.uid(), v_approves, case when v_approves then auth.uid() end, p_chip_counts)
  returning * into v_buy_in;
  if p_paid_by is not null then
    insert into public.buy_in_payments (buy_in_id, session_id, player_id, paid_by)
    values (v_buy_in.id, v_session.id, p_player, p_paid_by);
  end if;
  perform private.after_session_edit(v_session);
  return v_buy_in;
end;
$$;

-- Changes how a buy-in was paid (say someone who owed hands over cash). A player can for
-- their own until it's approved; whoever runs the session can for everyone else.
create function public.set_buy_in_paid_by(p_buy_in uuid, p_paid_by text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_buy_in public.buy_ins;
  v_session public.sessions;
begin
  perform private.require_user();
  perform private.check_paid_by(p_paid_by);
  select * into v_buy_in from public.buy_ins where id = p_buy_in;
  if not found then
    raise exception 'not_found';
  end if;
  v_session := private.player_session(v_buy_in.player_id);
  select * into v_buy_in from public.buy_ins where id = p_buy_in;
  if not found then
    raise exception 'not_found';
  end if;
  perform private.check_can_edit_player(v_session, v_buy_in.player_id);
  if v_buy_in.approved and not private.can_approve_seat(v_session, v_buy_in.player_id) then
    raise exception 'already_approved';
  end if;
  if p_paid_by is null then
    delete from public.buy_in_payments where buy_in_id = p_buy_in;
  else
    insert into public.buy_in_payments (buy_in_id, session_id, player_id, paid_by)
    values (p_buy_in, v_buy_in.session_id, v_buy_in.player_id, p_paid_by)
    on conflict (buy_in_id) do update set paid_by = excluded.paid_by;
  end if;
  update public.sessions set status = status where id = v_session.id;
end;
$$;

-- What cash the bank started with; null forgets it. The host and co-hosts.
create function public.set_bank_float(p_session uuid, p_float_cents bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
begin
  perform private.require_user();
  select * into v_session from public.sessions where id = p_session for update;
  if not found or not private.runs_session(v_session) then
    raise exception 'not_allowed';
  end if;
  if p_float_cents < 0 then
    raise exception 'invalid_amount';
  end if;
  if p_float_cents is null then
    delete from public.session_banks where session_id = p_session;
  else
    insert into public.session_banks (session_id, float_cents) values (p_session, p_float_cents)
    on conflict (session_id) do update set float_cents = excluded.float_cents, updated_at = now();
  end if;
  update public.sessions set status = status where id = p_session;
end;
$$;

-- Same as before, plus the history.
create or replace function public.remove_buy_in(p_buy_in uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_buy_in public.buy_ins;
  v_session public.sessions;
begin
  perform private.require_user();
  select * into v_buy_in from public.buy_ins where id = p_buy_in;
  if not found then
    raise exception 'not_found';
  end if;
  v_session := private.player_session(v_buy_in.player_id);
  -- Read it again now the session is locked: it may have just been approved or removed.
  select * into v_buy_in from public.buy_ins where id = p_buy_in;
  if not found then
    raise exception 'not_found';
  end if;
  perform private.check_can_edit_player(v_session, v_buy_in.player_id);
  if v_buy_in.approved and not private.can_approve_seat(v_session, v_buy_in.player_id) then
    raise exception 'already_approved';
  end if;
  perform private.log_poker_edit(v_session.id, v_buy_in.player_id, 'buy_in_removed', v_buy_in.amount_cents, null);
  delete from public.buy_ins where id = p_buy_in;
  perform private.after_session_edit(v_session);
end;
$$;

create or replace function public.set_cash_out(p_player uuid, p_amount_cents bigint, p_chip_counts jsonb default null)
returns public.session_players
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_row public.session_players;
  v_before public.session_players;
  v_approves boolean;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_edit_player(v_session, p_player);
  perform private.require_game(v_session, 'poker_cash');
  v_approves := private.can_approve_seat(v_session, p_player);
  select * into v_before from public.session_players where id = p_player;
  if not v_approves and v_before.cash_out_approved then
    raise exception 'already_approved';
  end if;
  if p_amount_cents is null or p_amount_cents < 0 then
    raise exception 'invalid_amount';
  end if;
  perform private.check_chip_counts(v_session, p_chip_counts, p_amount_cents);
  update public.session_players
     set cash_out_cents = p_amount_cents,
         cash_out_chips = p_chip_counts,
         is_live = false,
         cash_out_approved = v_approves,
         cash_out_approved_by = case when v_approves then auth.uid() end
   where id = p_player
  returning * into v_row;
  if v_before.cash_out_cents <> p_amount_cents then
    perform private.log_poker_edit(v_session.id, p_player, 'cash_out_changed', v_before.cash_out_cents, p_amount_cents);
  end if;
  perform private.after_session_edit(v_session);
  return v_row;
end;
$$;

-- Closing the table: several cash-outs at once, all saved or none.
-- p_cash_outs is [{"player": <seat id>, "cents": 1500}, ...]. The host and co-hosts, while live.
create function public.set_cash_outs(p_session uuid, p_cash_outs jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_row jsonb;
begin
  perform private.require_user();
  select * into v_session from public.sessions where id = p_session for update;
  if not found or not private.runs_session(v_session) then
    raise exception 'not_allowed';
  end if;
  if v_session.status <> 'live' then
    raise exception 'session_ended';
  end if;
  if jsonb_typeof(p_cash_outs) is distinct from 'array' then
    raise exception 'invalid_amount';
  end if;
  for v_row in select * from jsonb_array_elements(p_cash_outs) loop
    if not exists (select 1 from public.session_players where id = (v_row ->> 'player')::uuid and session_id = p_session) then
      raise exception 'not_in_session';
    end if;
    perform public.set_cash_out((v_row ->> 'player')::uuid, (v_row ->> 'cents')::bigint);
  end loop;
end;
$$;

-- Everyone cashed out and everything approved, as before. If the cash-outs don't match the
-- buy-ins it still stops, unless the host confirms, and then the difference is written down.
create or replace function private.ready_to_end_poker_cash(p_session uuid, p_confirm_mismatch boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_names text;
  v_in bigint;
  v_out bigint;
begin
  select string_agg(display_name, ', ' order by created_at) into v_names
    from public.session_players where session_id = p_session and cash_out_cents is null;
  if v_names is not null then
    raise exception 'players_not_cashed_out' using detail = v_names;
  end if;
  select string_agg(distinct p.display_name, ', ') into v_names
    from public.buy_ins b join public.session_players p on p.id = b.player_id
   where b.session_id = p_session and not b.approved;
  if v_names is not null then
    raise exception 'buy_ins_not_approved' using detail = v_names;
  end if;
  select string_agg(display_name, ', ' order by created_at) into v_names
    from public.session_players where session_id = p_session and not cash_out_approved;
  if v_names is not null then
    raise exception 'cash_outs_not_approved' using detail = v_names;
  end if;
  select coalesce(sum(amount_cents), 0) into v_in from public.buy_ins where session_id = p_session;
  select coalesce(sum(cash_out_cents), 0) into v_out from public.session_players where session_id = p_session;
  if v_in <> v_out then
    if not coalesce(p_confirm_mismatch, false) then
      raise exception 'ledger_mismatch' using detail = (v_out - v_in)::text;
    end if;
    perform private.log_poker_edit(p_session, null, 'ended_with_difference', null, v_out - v_in);
  end if;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.add_buy_in(uuid, bigint, jsonb, text)',
    'public.set_buy_in_paid_by(uuid, text)',
    'public.set_bank_float(uuid, bigint)',
    'public.set_cash_outs(uuid, jsonb)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
