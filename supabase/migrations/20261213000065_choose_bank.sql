-- Who holds the bank (Lucas, 2026-12-26). It's the host unless they pick somebody else in the
-- group, when starting or during the game.
--   * Buy-ins go to the bank, the bank pays people out, and credit is owed to the bank.
--   * While the game is live the bank can do what a co-host can. The host still runs the game,
--     ends it and picks what it accepts.
--   * Once anyone has bought in, the bank only changes when the new bank says they have the money.
--   * Handing over the host leaves the bank with whoever has the money.

-- Null is the host.
alter table public.sessions add column bank_id uuid references public.profiles (id) on delete set null;
create index sessions_bank_idx on public.sessions (bank_id) where bank_id is not null;

create function private.bank_of(p_session public.sessions)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_session.bank_id, p_session.owner_id);
$$;

-- Same as before, plus the bank while it's live.
create or replace function private.runs_session(p_session public.sessions)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_session.owner_id = auth.uid(), false)
      or (p_session.status = 'live'
          and private.is_group_member(p_session.group_id)
          and (coalesce(p_session.bank_id = auth.uid(), false)
               or exists (select 1 from public.session_cohosts c where c.session_id = p_session.id and c.user_id = auth.uid())));
$$;

-- Changing it ----------------------------------------------------------------------------------

create table public.bank_changes (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  -- The bank, or the host for them.
  asked_by uuid references public.profiles (id) on delete set null,
  -- What the old bank says they sent.
  amount_cents bigint not null check (amount_cents >= 0),
  -- venmo, zelle, app or cash. Null when there was nothing to send.
  via text check (via in ('venmo', 'zelle', 'app', 'cash')),
  -- The new bank becomes the host too.
  make_host boolean not null default false,
  status text not null default 'sent' check (status in ('sent', 'not_arrived', 'declined', 'done')),
  created_at timestamptz not null default now(),
  check (from_user <> to_user)
);
comment on table public.bank_changes is 'The bank being handed to someone else in a live session. It moves when they say the money arrived (done).';
create unique index bank_changes_open_idx on public.bank_changes (session_id) where status <> 'done';
create index bank_changes_from_idx on public.bank_changes (from_user);
create index bank_changes_to_idx on public.bank_changes (to_user);
create index bank_changes_session_idx on public.bank_changes (session_id);
alter table public.bank_changes enable row level security;
create policy "both sides and the hosts see a bank change" on public.bank_changes
  for select to authenticated
  using (from_user = (select auth.uid()) or to_user = (select auth.uid()) or private.runs_session_id(session_id));
revoke all on public.bank_changes from anon, authenticated;
grant select on public.bank_changes to authenticated;
grant all on public.bank_changes to service_role;
alter publication supabase_realtime add table public.bank_changes;

-- Whether this is the bank's own seat.
create function private.is_bank_seat(p_session public.sessions, p_player uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.session_players where id = p_player and user_id = private.bank_of(p_session));
$$;


-- What follows is the same as before, with the bank in place of the host.

create or replace function private.sync_debts(p_session uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_kind text;
  v_keep uuid[] := '{}';
  v_id uuid;
  v_row record;
begin
  select * into v_session from public.sessions where id = p_session;
  if not found or v_session.status <> 'ended' or not v_session.tracks_debts then
    return;
  end if;
  if v_session.money_mode = 'settle' then
    for v_row in select * from private.settle_up(p_session) loop
      insert into public.debts (session_id, kind, debtor_player_id, creditor_player_id, host_id, amount_cents)
      values (p_session, 'settle', v_row.from_player, v_row.to_player, v_session.owner_id, v_row.cents)
      on conflict (debtor_player_id, creditor_player_id) do update set amount_cents = excluded.amount_cents
      returning id into v_id;
      v_keep := v_keep || v_id;
    end loop;
  else
    for v_kind in select private.session_game_kinds(p_session) loop
      continue when to_regprocedure(format('private.owed_%s(uuid)', v_kind)) is null;
      for v_row in execute format('select * from private.owed_%s($1)', v_kind) using p_session loop
        -- A bank who played on credit owes themselves, which is nobody's debt.
        continue when v_row.owed_cents = 0
          or exists (select 1 from public.session_players where id = v_row.player_id and user_id = private.bank_of(v_session));
        insert into public.debts (session_id, kind, debtor_player_id, host_id, amount_cents)
        values (p_session, 'bank', v_row.player_id, private.bank_of(v_session), v_row.owed_cents)
        on conflict (debtor_player_id, creditor_player_id) do update set amount_cents = excluded.amount_cents
        returning id into v_id;
        v_keep := v_keep || v_id;
      end loop;
    end loop;
  end if;
  delete from public.debts d
   where d.session_id = p_session and d.id <> all (v_keep)
     and not exists (select 1 from public.debt_payments where debt_id = d.id);
  update public.debts set amount_cents = 0 where session_id = p_session and id <> all (v_keep);
end;
$$;
create or replace function private.player_tab(p_session public.sessions, p_player uuid)
returns table (limit_cents bigint, past_cents bigint, taken_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    coalesce((select l.limit_cents
                from public.credit_limits l
                join public.session_players sp on sp.id = p_player
               where l.group_id = p_session.group_id and l.host_id = private.bank_of(p_session)
                 and (l.user_id = sp.user_id or l.guest_id = sp.guest_id)), 0),
    coalesce((select sum(private.debt_left(d))
                from public.debts d
                join public.sessions s on s.id = d.session_id
               where d.kind = 'bank' and d.host_id = private.bank_of(p_session)
                 and s.group_id = p_session.group_id and s.id <> p_session.id
                 and private.person_key(d.debtor_player_id) = private.person_key(p_player)), 0)::bigint,
    coalesce((select sum(amount_cents) from public.debt_payments where payout_player_id = p_player), 0)::bigint;
$$;
create or replace function private.check_payment_accepted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_tab record;
  v_tonight bigint;
begin
  if tg_op = 'UPDATE' and new.paid_by <> old.paid_by and not (new.bounced and not old.bounced) then
    new.bounced := false;
    new.via := null;
  end if;
  if new.bounced then
    return new;
  end if;
  -- Changing a mark is an insert that turns into an update; the update is what gets checked.
  if tg_op = 'INSERT' and exists (select 1 from public.buy_in_payments where buy_in_id = new.buy_in_id) then
    return new;
  end if;
  -- Settling a debt is always fine, even where only owing is accepted.
  if tg_op = 'UPDATE' and (old.paid_by = 'owed' or old.paid_by = new.paid_by) then
    return new;
  end if;
  select * into v_session from public.sessions where id = new.session_id;
  if not coalesce(v_session.settings -> 'payments', '["cash", "app"]'::jsonb) ? new.paid_by then
    raise exception 'payment_not_accepted';
  end if;
  if new.paid_by = 'owed' and private.bank_of(v_session) is distinct from auth.uid()
     and not exists (select 1 from public.session_players where id = new.player_id and user_id = private.bank_of(v_session)) then
    select * into v_tab from private.player_tab(v_session, new.player_id);
    select greatest(coalesce(sum(b.amount_cents), 0) - coalesce(max(sp.cash_out_cents), 0), 0) into v_tonight
      from public.buy_in_payments p
      join public.buy_ins b on b.id = p.buy_in_id
      join public.session_players sp on sp.id = p.player_id
     where p.player_id = new.player_id and p.paid_by = 'owed' and p.buy_in_id <> new.buy_in_id;
    if v_tab.past_cents + v_tonight + (select amount_cents from public.buy_ins where id = new.buy_in_id) > v_tab.limit_cents then
      raise exception 'over_credit_limit';
    end if;
  end if;
  return new;
end;
$$;
create or replace function public.take_from_payout(p_player uuid, p_amount_cents bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_row public.debts;
  v_batch uuid := gen_random_uuid();
  v_left bigint := p_amount_cents;
  v_open bigint;
  v_due bigint;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_edit_player(v_session, p_player);
  if not private.can_approve_seat(v_session, p_player) then
    raise exception 'not_allowed';
  end if;
  select sp.cash_out_cents - coalesce((select sum(b.amount_cents) from public.buy_ins b
                                         join public.buy_in_payments p on p.buy_in_id = b.id and p.paid_by = 'owed'
                                        where b.player_id = sp.id), 0)
    into v_due from public.session_players sp where sp.id = p_player;
  if p_amount_cents is null or p_amount_cents < 0 or (p_amount_cents > 0 and p_amount_cents > coalesce(v_due, 0)) then
    raise exception 'invalid_amount';
  end if;
  perform 1 from public.debts where host_id = private.bank_of(v_session) and kind = 'bank' order by id for update;
  delete from public.debt_payments where payout_player_id = p_player;
  for v_row in
    select d.* from public.debts d join public.sessions s on s.id = d.session_id
     where d.kind = 'bank' and d.host_id = private.bank_of(v_session) and s.group_id = v_session.group_id and s.id <> v_session.id
       and private.person_key(d.debtor_player_id) = private.person_key(p_player)
     order by s.ended_at, d.id
  loop
    exit when v_left = 0;
    v_open := private.debt_left(v_row);
    continue when v_open = 0;
    insert into public.debt_payments (batch_id, debt_id, amount_cents, method, confirmed, payout_player_id, created_by)
    values (v_batch, v_row.id, least(v_open, v_left), 'payout', true, p_player, auth.uid());
    v_left := v_left - least(v_open, v_left);
  end loop;
  if v_left > 0 then
    raise exception 'invalid_amount';
  end if;
  update public.sessions set status = status where id = v_session.id;
end;
$$;

-- Same as before, but only the ways the session takes money (either, if it only takes credit).
create or replace function public.set_cash_out_paid(p_player uuid, p_app_cents bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_cash_out bigint;
  v_payments jsonb;
  v_pay bigint;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_edit_player(v_session, p_player);
  if not private.can_approve_seat(v_session, p_player) then
    raise exception 'not_allowed';
  end if;
  select cash_out_cents into v_cash_out from public.session_players where id = p_player;
  if v_cash_out is null then
    raise exception 'no_cash_out';
  end if;
  if p_app_cents is null then
    delete from public.cash_out_payments where player_id = p_player;
  elsif p_app_cents < 0 or p_app_cents > v_cash_out then
    raise exception 'invalid_amount';
  else
    v_payments := coalesce(v_session.settings -> 'payments', '["cash", "app"]'::jsonb);
    -- What's actually handed over, once tonight's credit and any older debt come off.
    v_pay := v_cash_out
      - coalesce((select sum(b.amount_cents) from public.buy_ins b join public.buy_in_payments p on p.buy_in_id = b.id and p.paid_by = 'owed' where b.player_id = p_player), 0)
      - coalesce((select sum(amount_cents) from public.debt_payments where payout_player_id = p_player), 0);
    if v_payments ?| array['cash', 'app']
       and ((p_app_cents > 0 and not v_payments ? 'app') or (p_app_cents < v_pay and not v_payments ? 'cash')) then
      raise exception 'payment_not_accepted';
    end if;
    insert into public.cash_out_payments (player_id, session_id, app_cents) values (p_player, v_session.id, p_app_cents)
    on conflict (player_id) do update set app_cents = excluded.app_cents, updated_at = now();
  end if;
  update public.sessions set status = status where id = v_session.id;
end;
$$;

-- Same as before, with the bank. Their own buy-in is money they already hold, so it's never unconfirmed.
create or replace function public.add_buy_in(
  p_player uuid, p_amount_cents bigint, p_chip_counts jsonb default null, p_paid_by text default null, p_via text default null
)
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
  if p_via is not null and (p_via not in ('venmo', 'zelle') or p_paid_by is distinct from 'app') then
    raise exception 'invalid_paid_by';
  end if;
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
  if p_paid_by = 'app' and private.bank_of(v_session) is distinct from auth.uid()
     and not private.is_bank_seat(v_session, p_player) then
    v_approves := false;
  end if;
  perform private.check_chip_counts(v_session, p_chip_counts, p_amount_cents);
  insert into public.buy_ins (session_id, player_id, amount_cents, entered_by, approved, approved_by, chip_counts)
  values (v_session.id, p_player, p_amount_cents, auth.uid(), v_approves, case when v_approves then auth.uid() end, p_chip_counts)
  returning * into v_buy_in;
  if p_paid_by is not null then
    insert into public.buy_in_payments (buy_in_id, session_id, player_id, paid_by, via)
    values (v_buy_in.id, v_session.id, p_player, p_paid_by, p_via);
  end if;
  perform private.after_session_edit(v_session);
  return v_buy_in;
end;
$$;
create or replace function public.approve_buy_ins(p_player uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_count integer;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_approve(v_session, p_player);
  update public.buy_ins b set approved = true, approved_by = auth.uid()
   where b.player_id = p_player and not b.approved
     and (private.bank_of(v_session) = auth.uid()
          or private.is_bank_seat(v_session, p_player)
          or not exists (select 1 from public.buy_in_payments p where p.buy_in_id = b.id and p.paid_by = 'app'));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
create or replace function public.confirm_buy_ins(p_buy_ins uuid[], p_arrived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_buy_in public.buy_ins;
  v_session public.sessions;
  v_app boolean;
begin
  perform private.require_user();
  if p_arrived is null then
    raise exception 'not_allowed';
  end if;
  for v_id in select distinct x from unnest(p_buy_ins) x order by x loop
    select * into v_buy_in from public.buy_ins where id = v_id;
    if not found then
      raise exception 'not_found';
    end if;
    v_session := private.player_session(v_buy_in.player_id);
    perform private.check_can_approve(v_session, v_buy_in.player_id);
    -- Read it again now the session is locked: it may have just been answered or removed.
    select * into v_buy_in from public.buy_ins where id = v_id;
    if not found then
      raise exception 'not_found';
    end if;
    continue when v_buy_in.approved;
    v_app := exists (select 1 from public.buy_in_payments where buy_in_id = v_id and paid_by = 'app')
      and not private.is_bank_seat(v_session, v_buy_in.player_id);
    if (v_app and private.bank_of(v_session) is distinct from auth.uid()) or (not v_app and not p_arrived) then
      raise exception 'not_allowed';
    end if;
    if not p_arrived then
      update public.buy_in_payments set paid_by = 'owed', bounced = true where buy_in_id = v_id;
    end if;
    update public.buy_ins set approved = true, approved_by = auth.uid() where id = v_id;
  end loop;
end;
$$;
create or replace function private.bank_between_us(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.sessions s
      join public.session_players sp on sp.session_id = s.id
     where s.money_mode = 'bank'
       and ((private.bank_of(s) = p_user and sp.user_id = auth.uid() and s.status = 'live')
         or (private.bank_of(s) = auth.uid() and sp.user_id = p_user
             and (s.status = 'live' or s.ended_at > now() - interval '7 days')
             and exists (select 1 from public.buy_ins b where b.player_id = sp.id)))
  )
  -- Or one of you is taking the bank over from the other.
  or exists (
    select 1 from public.bank_changes c
     where c.status in ('sent', 'not_arrived')
       and ((c.from_user = auth.uid() and c.to_user = p_user) or (c.from_user = p_user and c.to_user = auth.uid()))
  )
  -- Or you hold the bank and could hand it to them, since they help run the game.
  or exists (
    select 1 from public.sessions s
     where s.money_mode = 'bank' and s.status = 'live' and private.bank_of(s) = auth.uid()
       and (s.owner_id = p_user
            or exists (select 1 from public.session_cohosts c where c.session_id = s.id and c.user_id = p_user))
  );
$$;

-- The host can hand over the session with payments unconfirmed now: they stay the bank.
drop trigger payments_before_handover on public.sessions;
drop function private.payments_before_handover();

-- The money doesn't move with the host, so neither does the bank.
create function private.keep_bank()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.bank_id is null and new.money_mode = 'bank' and new.status = 'live'
     and exists (select 1 from public.buy_ins where session_id = new.id) then
    new.bank_id := old.owner_id;
  end if;
  return new;
end;
$$;
create trigger keep_bank before update of owner_id on public.sessions
  for each row when (new.owner_id is distinct from old.owner_id)
  execute function private.keep_bank();

-- A game can't end while the bank is changing hands: who's owed what depends on it.
create function private.bank_settled_before_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.bank_changes where session_id = new.id and status in ('sent', 'not_arrived')) then
    raise exception 'bank_changing';
  end if;
  return new;
end;
$$;
create trigger bank_settled_before_end before update of status on public.sessions
  for each row when (old.status = 'live' and new.status = 'ended')
  execute function private.bank_settled_before_end();

-- Payments sent to this bank that they haven't answered. Nobody else could check them later.
create function private.bank_has_unconfirmed(p_session public.sessions)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.buy_ins b join public.buy_in_payments p on p.buy_in_id = b.id
     where b.session_id = p_session.id and not b.approved and p.paid_by = 'app'
       and not private.is_bank_seat(p_session, b.player_id)
  );
$$;

-- Hands the bank to the host, a co-host or someone still playing. The bank or the host asks.
-- Before anyone has bought in it's done at once; after that it waits for the new bank to say
-- the money arrived. Asking again after they said no replaces the old one.
create function public.change_bank(
  p_session uuid, p_to uuid, p_amount_cents bigint default 0, p_via text default null, p_make_host boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_session public.sessions;
  v_bank uuid;
begin
  select * into v_session from public.sessions where id = p_session for update;
  if not found then
    raise exception 'not_allowed';
  end if;
  v_bank := private.bank_of(v_session);
  if v_session.status <> 'live' then
    raise exception 'session_ended';
  end if;
  if v_session.money_mode <> 'bank' or not private.is_group_member(v_session.group_id)
     or not (v_me = v_bank or v_me = v_session.owner_id)
     or (coalesce(p_make_host, false) and v_session.owner_id is distinct from v_me) then
    raise exception 'not_allowed';
  end if;
  if p_to is null or p_to = v_bank
     or not exists (select 1 from public.group_members where group_id = v_session.group_id and user_id = p_to)
     or not (p_to = v_session.owner_id
             or exists (select 1 from public.session_cohosts where session_id = p_session and user_id = p_to)
             or exists (select 1 from public.session_players where session_id = p_session and user_id = p_to and is_live)) then
    raise exception 'invalid_user';
  end if;
  if p_amount_cents is null or p_amount_cents < 0 or p_via not in ('venmo', 'zelle', 'app', 'cash') then
    raise exception 'invalid_amount';
  end if;
  if private.bank_has_unconfirmed(v_session) then
    raise exception 'payments_not_confirmed';
  end if;
  if exists (select 1 from public.bank_changes where session_id = p_session and status in ('sent', 'not_arrived')) then
    raise exception 'bank_changing';
  end if;
  delete from public.bank_changes where session_id = p_session and status = 'declined';
  if not exists (select 1 from public.buy_ins where session_id = p_session) then
    perform private.set_bank(v_session, p_to, coalesce(p_make_host, false));
  else
    insert into public.bank_changes (session_id, from_user, to_user, asked_by, amount_cents, via, make_host)
    values (p_session, v_bank, p_to, v_me, p_amount_cents, p_via, coalesce(p_make_host, false));
    update public.sessions set status = status where id = p_session;
  end if;
end;
$$;

create function private.set_bank(p_session public.sessions, p_to uuid, p_make_host boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_make_host then
    delete from public.session_cohosts where session_id = p_session.id and user_id = p_to;
  end if;
  update public.sessions
     set bank_id = p_to, owner_id = case when p_make_host then p_to else owner_id end
   where id = p_session.id;
end;
$$;

-- The new bank's answer: 'done' (the money is here, so they're the bank from now on),
-- 'not_arrived' (keep waiting) or 'declined' (they don't want to be the bank).
create function public.answer_bank_change(p_change uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_change public.bank_changes;
  v_session public.sessions;
begin
  select * into v_change from public.bank_changes where id = p_change;
  if not found or v_change.to_user <> v_me then
    raise exception 'not_found';
  end if;
  if p_answer is null or p_answer not in ('done', 'not_arrived', 'declined') then
    raise exception 'not_allowed';
  end if;
  select * into v_session from public.sessions where id = v_change.session_id for update;
  -- Read it again now the session is locked: it may have just been cancelled.
  select * into v_change from public.bank_changes where id = p_change and status in ('sent', 'not_arrived');
  if not found then
    raise exception 'not_found';
  end if;
  if p_answer = 'done' then
    if v_session.status <> 'live' then
      raise exception 'session_ended';
    end if;
    if not private.is_group_member(v_session.group_id) then
      raise exception 'not_allowed';
    end if;
    -- One that came in to the old bank since.
    if private.bank_has_unconfirmed(v_session) then
      raise exception 'payments_not_confirmed';
    end if;
    -- The host only changes too if whoever asked is still the host.
    perform private.set_bank(v_session, v_me, v_change.make_host and v_change.asked_by = v_session.owner_id);
  end if;
  update public.bank_changes set status = p_answer where id = p_change;
  update public.sessions set status = status where id = v_session.id;
end;
$$;

-- Calls it off, or clears one that was declined. The old bank or the host.
create function public.cancel_bank_change(p_change uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_session public.sessions;
begin
  select s.* into v_session from public.sessions s
    join public.bank_changes c on c.session_id = s.id where c.id = p_change for update of s;
  if not found or not (v_me = private.bank_of(v_session) or v_me = v_session.owner_id) then
    raise exception 'not_allowed';
  end if;
  delete from public.bank_changes where id = p_change and status <> 'done';
  if not found then
    raise exception 'not_found';
  end if;
  update public.sessions set status = status where id = v_session.id;
end;
$$;

-- Same as before, plus p_bank: who in the group holds the bank, left out for you.
drop function public.start_session(uuid, text, jsonb, uuid, text, boolean);
create function public.start_session(
  p_group uuid,
  p_game_kind text default 'poker_cash',
  p_settings jsonb default '{}'::jsonb,
  p_preset uuid default null,
  p_money_mode text default null,
  p_playing boolean default true,
  p_bank uuid default null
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
  if p_bank is not null and p_bank <> v_user
     and (v_mode <> 'bank' or not exists (select 1 from public.group_members where group_id = p_group and user_id = p_bank)) then
    raise exception 'invalid_user';
  end if;
  insert into public.sessions (group_id, owner_id, game_kind, settings, preset_id, money_mode, bank_id)
  values (p_group, v_user, v_game, v_settings, p_preset, v_mode, nullif(p_bank, v_user))
  returning * into v_session;
  if coalesce(p_playing, true) then
    perform private.add_player(v_session.id, v_user);
  end if;
  return v_session;
end;
$$;

revoke all on function private.bank_of(public.sessions) from public;
revoke all on function private.is_bank_seat(public.sessions, uuid) from public;
revoke all on function private.keep_bank() from public;
revoke all on function private.bank_settled_before_end() from public;
revoke all on function private.bank_has_unconfirmed(public.sessions) from public;
revoke all on function private.set_bank(public.sessions, uuid, boolean) from public;
revoke all on function public.start_session(uuid, text, jsonb, uuid, text, boolean, uuid) from public, anon;
grant execute on function public.start_session(uuid, text, jsonb, uuid, text, boolean, uuid) to authenticated;
revoke all on function public.change_bank(uuid, uuid, bigint, text, boolean) from public, anon;
grant execute on function public.change_bank(uuid, uuid, bigint, text, boolean) to authenticated;
revoke all on function public.answer_bank_change(uuid, text) from public, anon;
grant execute on function public.answer_bank_change(uuid, text) to authenticated;
revoke all on function public.cancel_bank_change(uuid) from public, anon;
grant execute on function public.cancel_bank_change(uuid) to authenticated;
