-- Debts that follow a player from game to game: one running tab for each person in a group.
--
-- * When a night ends, whatever a player still owes becomes a debt of its own. In a bank
--   session it's owed to whoever hosted. In a settle-up session each payment between two
--   players is one. Results, leaderboards and stats never change because of a debt.
-- * Payments come off the oldest night first. The person who owes can say they've paid, which
--   waits for a yes. The person who's owed (or that night's host) records one directly.
-- * Credit limits, per host and person in a group. They start at 0. Credit left counts
--   everything unpaid from past nights. Only the host can go over.
-- * Only the two people and that night's host see a debt, plus co-hosts on bank nights they
--   helped run.

-- Nights that finished before this existed were settled some other way, so fixing one of
-- their numbers now mustn't bring up a debt.
alter table public.sessions add column tracks_debts boolean not null default true;
update public.sessions set tracks_debts = false where status = 'ended';

create table public.debts (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions (id) on delete cascade,
  kind text not null check (kind in ('bank', 'settle')),
  -- Seats rather than accounts, so a guest's debts move with them when they join.
  debtor_player_id uuid not null references public.session_players (id) on delete cascade,
  -- Null for a bank debt, which is owed to the host.
  creditor_player_id uuid references public.session_players (id) on delete cascade,
  -- Whoever hosted when the night ended.
  host_id uuid references public.profiles (id) on delete set null,
  amount_cents bigint not null check (amount_cents >= 0),
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'bank') = (creditor_player_id is null)),
  unique nulls not distinct (debtor_player_id, creditor_player_id)
);
create index debts_session_idx on public.debts (session_id);
create index debts_creditor_idx on public.debts (creditor_player_id);
create index debts_host_idx on public.debts (host_id);

create table public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  -- One payment can cover several nights: the same batch on each.
  batch_id uuid not null,
  debt_id uuid not null references public.debts (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  method text not null check (method in ('cash', 'app', 'payout', 'forgiven')),
  -- False while it waits for the person who's owed to say yes.
  confirmed boolean not null,
  -- For one taken off a payout, whose seat it was.
  payout_player_id uuid references public.session_players (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((method = 'payout') = (payout_player_id is not null))
);
create index debt_payments_debt_idx on public.debt_payments (debt_id);
create index debt_payments_batch_idx on public.debt_payments (batch_id);
create index debt_payments_payout_idx on public.debt_payments (payout_player_id) where payout_player_id is not null;

create table public.credit_limits (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  host_id uuid not null references public.profiles (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete cascade,
  guest_id uuid references public.group_guests (id) on delete cascade,
  limit_cents bigint not null check (limit_cents > 0),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(user_id, guest_id) = 1),
  unique nulls not distinct (group_id, host_id, user_id, guest_id)
);
comment on table public.credit_limits is 'How much a host lets someone owe them. No row is 0: no credit.';
create index credit_limits_user_idx on public.credit_limits (user_id);
create index credit_limits_guest_idx on public.credit_limits (guest_id);

alter table public.debts enable row level security;
alter table public.debt_payments enable row level security;
alter table public.credit_limits enable row level security;
create policy "a host and the person see a credit limit" on public.credit_limits
  for select to authenticated using (host_id = (select auth.uid()) or user_id = (select auth.uid()));
revoke all on public.debts, public.debt_payments, public.credit_limits from anon, authenticated;
grant select on public.debts, public.debt_payments, public.credit_limits to authenticated;
grant all on public.debts, public.debt_payments, public.credit_limits to service_role;

-- Who's who ------------------------------------------------------------------------------------

-- One key per person across nights. Someone whose account is gone is only themselves on that night.
create function private.person_key(p_player uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(user_id::text, 'guest:' || guest_id, 'seat:' || id) from public.session_players where id = p_player;
$$;

create function private.debt_left(p_debt public.debts)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(p_debt.amount_cents - coalesce(sum(amount_cents), 0), 0)::bigint
    from public.debt_payments where debt_id = p_debt.id and confirmed;
$$;

create function private.owes_debt(p_debt public.debts)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_my_seat(p_debt.debtor_player_id);
$$;

-- Whether you can say a debt is paid: you're owed it, or you hosted that night. Never your own debt.
create function private.can_close_debt(p_debt public.debts)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not private.owes_debt(p_debt)
     and (coalesce(p_debt.host_id = auth.uid(), false)
          or (p_debt.creditor_player_id is not null and private.is_my_seat(p_debt.creditor_player_id)));
$$;

create function private.can_see_debt(p_debt public.debts)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.owes_debt(p_debt)
      or private.can_close_debt(p_debt)
      or (p_debt.kind = 'bank'
          and exists (select 1 from public.session_cohosts c where c.session_id = p_debt.session_id and c.user_id = auth.uid()));
$$;

grant execute on function private.can_see_debt(public.debts) to authenticated;
create policy "the people in a debt see it" on public.debts
  for select to authenticated using (private.can_see_debt(debts));
create policy "the people in a debt see its payments" on public.debt_payments
  for select to authenticated using (exists (select 1 from public.debts d where d.id = debt_id));

-- Every debt on the same tab: the same two people in the same group.
create function private.tab_of(p_debt public.debts)
returns setof public.debts
language sql
stable
security definer
set search_path = ''
as $$
  select d.*
    from public.debts d
    join public.sessions s on s.id = d.session_id
   where s.group_id = (select group_id from public.sessions where id = p_debt.session_id)
     and private.person_key(d.debtor_player_id) = private.person_key(p_debt.debtor_player_id)
     and coalesce(private.person_key(d.creditor_player_id), d.host_id::text)
         = coalesce(private.person_key(p_debt.creditor_player_id), p_debt.host_id::text)
   order by s.ended_at, d.id;
$$;

-- Making debts when a night ends ---------------------------------------------------------------

-- What each player still owes the bank, for a game with a bank. Like compute_results_<kind>,
-- a game without one of these has nothing to owe.
create function private.owed_poker_cash(p_session uuid)
returns table (player_id uuid, owed_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select sp.id, greatest(sum(b.amount_cents) - coalesce(sp.cash_out_cents, 0), 0)::bigint
    from public.session_players sp
    join public.buy_ins b on b.player_id = sp.id
    join public.buy_in_payments p on p.buy_in_id = b.id and p.paid_by = 'owed'
   where sp.session_id = p_session
   group by sp.id;
$$;

-- The fewest payments that square everyone up. The same steps as settleUp in src/lib/settleUp.ts,
-- in the same order, so the debts match the card on the session.
create function private.settle_up(p_session uuid)
returns table (from_player uuid, to_player uuid, cents bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
  v_nets bigint[];
  v_from int;
  v_to int;
begin
  select array_agg(n.id order by n.name, n.id), array_agg(n.net order by n.name, n.id) into v_ids, v_nets
    from (select sp.id, lower(sp.display_name) collate "C" as name, sum(r.result_cents)::bigint as net
            from public.session_results r
            join public.session_players sp on sp.id = r.player_id
           where r.session_id = p_session
           group by sp.id) n;
  loop
    select i into v_from from unnest(v_nets) with ordinality x(v, i) order by v, i limit 1;
    select i into v_to from unnest(v_nets) with ordinality x(v, i) order by v desc, i limit 1;
    exit when v_from is null or v_nets[v_from] >= 0 or v_nets[v_to] <= 0;
    from_player := v_ids[v_from];
    to_player := v_ids[v_to];
    cents := least(-v_nets[v_from], v_nets[v_to]);
    v_nets[v_from] := v_nets[v_from] + cents;
    v_nets[v_to] := v_nets[v_to] - cents;
    return next;
  end loop;
end;
$$;

-- Brings an ended night's debts in line with its numbers. Payments already made are kept.
create function private.sync_debts(p_session uuid)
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
        -- A host who played on credit owes themselves, which is nobody's debt.
        continue when v_row.owed_cents = 0
          or exists (select 1 from public.session_players where id = v_row.player_id and user_id = v_session.owner_id);
        insert into public.debts (session_id, kind, debtor_player_id, host_id, amount_cents)
        values (p_session, 'bank', v_row.player_id, v_session.owner_id, v_row.owed_cents)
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

-- Same as before, plus the debts.
create or replace function private.recompute_results(p_session uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
begin
  delete from public.session_results where session_id = p_session;
  for v_kind in select private.session_game_kinds(p_session) loop
    if to_regprocedure(format('private.compute_results_%s(uuid)', v_kind)) is null then
      raise exception 'unknown_game';
    end if;
    execute format(
      'insert into public.session_results (session_id, player_id, game_kind, result_cents)
       select $1, r.player_id, $2, r.result_cents from private.compute_results_%s($1) r',
      v_kind
    ) using p_session, v_kind;
  end loop;
  perform private.sync_debts(p_session);
end;
$$;

-- Marking how a buy-in was paid after the night has ended changes no result, only the debt.
create function private.debts_follow_payments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.sync_debts(coalesce(new.session_id, old.session_id));
  return null;
end;
$$;
create trigger debts_follow_payments after insert or update or delete on public.buy_in_payments
  for each row execute function private.debts_follow_payments();

-- Credit ---------------------------------------------------------------------------------------

-- What a player owes a session's host from other nights, their limit, and what's been taken
-- off this night's payout for those older debts.
create function private.player_tab(p_session public.sessions, p_player uuid)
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
               where l.group_id = p_session.group_id and l.host_id = p_session.owner_id
                 and (l.user_id = sp.user_id or l.guest_id = sp.guest_id)), 0),
    coalesce((select sum(private.debt_left(d))
                from public.debts d
                join public.sessions s on s.id = d.session_id
               where d.kind = 'bank' and d.host_id = p_session.owner_id
                 and s.group_id = p_session.group_id and s.id <> p_session.id
                 and private.person_key(d.debtor_player_id) = private.person_key(p_player)), 0)::bigint,
    coalesce((select sum(amount_cents) from public.debt_payments where payout_player_id = p_player), 0)::bigint;
$$;

-- The tabs that matter at this table: everyone's for whoever runs it, otherwise your own.
create function public.session_tabs(p_session uuid)
returns table (player_id uuid, limit_cents bigint, past_cents bigint, taken_cents bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select sp.id, t.*
    from public.sessions s
    join public.session_players sp on sp.session_id = s.id
   cross join lateral private.player_tab(s, sp.id) t
   where s.id = p_session and (sp.user_id = auth.uid() or private.runs_session(s));
$$;

-- Same as before, plus the credit limit. The host can go over it (the app asks them first).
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
  if new.paid_by = 'owed' and v_session.owner_id is distinct from auth.uid()
     and not exists (select 1 from public.session_players where id = new.player_id and user_id = v_session.owner_id) then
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

-- How much you let someone in the group owe you. 0 is no credit.
create function public.set_credit_limit(p_group uuid, p_limit_cents bigint, p_user uuid default null, p_guest uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
begin
  if not private.is_group_member(p_group) or num_nonnulls(p_user, p_guest) <> 1 or p_user = v_me then
    raise exception 'not_allowed';
  end if;
  if not exists (select 1 from public.group_members where group_id = p_group and user_id = p_user)
     and not exists (select 1 from public.group_guests where group_id = p_group and id = p_guest) then
    raise exception 'not_found';
  end if;
  if p_limit_cents is null or p_limit_cents < 0 then
    raise exception 'invalid_amount';
  end if;
  delete from public.credit_limits
   where group_id = p_group and host_id = v_me and (user_id = p_user or guest_id = p_guest);
  if p_limit_cents > 0 then
    insert into public.credit_limits (group_id, host_id, user_id, guest_id, limit_cents)
    values (p_group, v_me, p_user, p_guest, p_limit_cents);
  end if;
end;
$$;

-- Paying ---------------------------------------------------------------------------------------

-- A payment on the tab this debt is part of, oldest night first. Yours waits for a yes; one
-- recorded by the person who's owed (or that night's host) counts straight away. They can
-- also forgive some or all of it.
create function public.pay_debt(p_debt uuid, p_amount_cents bigint, p_method text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_debt public.debts;
  v_row public.debts;
  v_mine boolean;
  v_batch uuid := gen_random_uuid();
  v_left bigint := p_amount_cents;
  v_open bigint;
begin
  perform private.require_user();
  select * into v_debt from public.debts where id = p_debt;
  if not found or not private.can_see_debt(v_debt) then
    raise exception 'not_found';
  end if;
  v_mine := private.owes_debt(v_debt);
  if not v_mine and not private.can_close_debt(v_debt) then
    raise exception 'not_allowed';
  end if;
  if p_method is null or p_method not in ('cash', 'app', 'forgiven') or (v_mine and p_method = 'forgiven') then
    raise exception 'not_allowed';
  end if;
  if p_amount_cents is null or p_amount_cents <= 0 then
    raise exception 'invalid_amount';
  end if;
  -- One payment at a time on a tab, so two at once can't both count.
  perform 1 from public.debts where id in (select id from private.tab_of(v_debt)) order by id for update;
  for v_row in select * from private.tab_of(v_debt) loop
    exit when v_left = 0;
    continue when not v_mine and not private.can_close_debt(v_row);
    v_open := private.debt_left(v_row);
    if v_mine then
      v_open := v_open - coalesce((select sum(amount_cents) from public.debt_payments where debt_id = v_row.id and not confirmed), 0);
    end if;
    continue when v_open <= 0;
    insert into public.debt_payments (batch_id, debt_id, amount_cents, method, confirmed, created_by)
    values (v_batch, v_row.id, least(v_open, v_left), p_method, not v_mine, auth.uid());
    v_left := v_left - least(v_open, v_left);
  end loop;
  if v_left > 0 then
    raise exception 'invalid_amount';  -- more than is owed
  end if;
end;
$$;

-- Yes or no to a payment. No takes it away: one that's waiting (the person who made it can
-- take it back too), or one you recorded by mistake.
create function public.answer_debt_payment(p_batch uuid, p_yes boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay record;
  v_debt public.debts;
  v_left bigint;
  v_found boolean := false;
begin
  perform private.require_user();
  perform 1 from public.debts
    where id in (select debt_id from public.debt_payments where batch_id = p_batch) order by id for update;
  for v_pay in select * from public.debt_payments where batch_id = p_batch loop
    select * into v_debt from public.debts where id = v_pay.debt_id;
    if private.can_close_debt(v_debt) then
      if not p_yes then
        -- One off a payout is undone from the cash-out it came from.
        if v_pay.method = 'payout' then
          raise exception 'not_allowed';
        end if;
        delete from public.debt_payments where id = v_pay.id;
      elsif not v_pay.confirmed then
        -- Something else may have been recorded since: never more than is left.
        v_left := private.debt_left(v_debt);
        if v_left = 0 then
          delete from public.debt_payments where id = v_pay.id;
        else
          update public.debt_payments set confirmed = true, amount_cents = least(amount_cents, v_left) where id = v_pay.id;
        end if;
      end if;
      v_found := true;
    elsif not p_yes and not v_pay.confirmed and private.owes_debt(v_debt) then
      delete from public.debt_payments where id = v_pay.id;
      v_found := true;
    end if;
  end loop;
  if not v_found then
    raise exception 'not_found';
  end if;
end;
$$;

-- Marks a tab as reminded, which puts it at the top of the other person's app.
create function public.remind_debt(p_debt uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_debt public.debts;
begin
  perform private.require_user();
  select * into v_debt from public.debts where id = p_debt;
  if not found or not private.can_close_debt(v_debt) then
    raise exception 'not_allowed';
  end if;
  update public.debts d set reminded_at = now()
   where d.id in (select t.id from private.tab_of(v_debt) t where private.can_close_debt(t));
end;
$$;

-- Takes older debts to this host off a player's payout, with their say-so. Replaces whatever
-- was taken off it before; 0 takes it back.
create function public.take_from_payout(p_player uuid, p_amount_cents bigint)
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
  perform 1 from public.debts where host_id = v_session.owner_id and kind = 'bank' order by id for update;
  delete from public.debt_payments where payout_player_id = p_player;
  for v_row in
    select d.* from public.debts d join public.sessions s on s.id = d.session_id
     where d.kind = 'bank' and d.host_id = v_session.owner_id and s.group_id = v_session.group_id and s.id <> v_session.id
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

-- Same as before, plus: what was taken off the old payout goes back on the tab.
create or replace function private.clear_cash_out_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.cash_out_payments where player_id = new.id;
  delete from public.debt_payments where payout_player_id = new.id;
  return null;
end;
$$;

-- Reading --------------------------------------------------------------------------------------

-- Every debt you're part of (paid ones too), in one group or all of them, newest night first.
create function public.list_debts(p_group uuid default null)
returns table (
  id uuid, group_id uuid, group_name text, currency text,
  session_id uuid, session_title text, ended_at timestamptz, kind text,
  debtor_key text, debtor_user uuid, debtor_guest uuid, debtor_name text,
  creditor_key text, creditor_user uuid, creditor_name text,
  amount_cents bigint, left_cents bigint, reminded_at timestamptz,
  mine boolean, can_close boolean, payments jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, g.id, g.name, g.currency,
         s.id, coalesce(nullif(trim(s.name), ''), gp.name, g.name), s.ended_at, d.kind,
         private.person_key(o.id), o.user_id, o.guest_id, coalesce(op.display_name, og.display_name, o.display_name),
         coalesce(private.person_key(c.id), h.id::text), coalesce(c.user_id, case when d.kind = 'bank' then h.id end),
         case when d.kind = 'bank' then h.display_name else coalesce(cp.display_name, cg.display_name, c.display_name) end,
         d.amount_cents, private.debt_left(d), d.reminded_at,
         private.owes_debt(d), private.can_close_debt(d),
         coalesce((select jsonb_agg(jsonb_build_object('batch', p.batch_id, 'cents', p.amount_cents, 'method', p.method,
                                                       'confirmed', p.confirmed, 'at', p.created_at) order by p.created_at, p.id)
                     from public.debt_payments p where p.debt_id = d.id), '[]'::jsonb)
    from public.debts d
    join public.sessions s on s.id = d.session_id
    join public.groups g on g.id = s.group_id
    join public.session_players o on o.id = d.debtor_player_id
    left join public.profiles op on op.id = o.user_id
    left join public.group_guests og on og.id = o.guest_id
    left join public.session_players c on c.id = d.creditor_player_id
    left join public.profiles cp on cp.id = c.user_id
    left join public.group_guests cg on cg.id = c.guest_id
    left join public.profiles h on h.id = d.host_id
    left join public.game_presets gp on gp.id = s.preset_id
   where (p_group is null or g.id = p_group)
     and (d.kind = 'settle' or h.id is not null)
     and private.can_see_debt(d)
   order by s.ended_at desc, d.id;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'person_key(uuid)', 'debt_left(public.debts)', 'owes_debt(public.debts)', 'can_close_debt(public.debts)',
    'can_see_debt(public.debts)', 'tab_of(public.debts)', 'owed_poker_cash(uuid)', 'settle_up(uuid)', 'sync_debts(uuid)',
    'debts_follow_payments()', 'player_tab(public.sessions, uuid)'
  ] loop
    execute format('revoke all on function private.%s from public', f);
  end loop;
  foreach f in array array[
    'session_tabs(uuid)', 'set_credit_limit(uuid, bigint, uuid, uuid)', 'pay_debt(uuid, bigint, text)',
    'answer_debt_payment(uuid, boolean)', 'remind_debt(uuid)', 'take_from_payout(uuid, bigint)', 'list_debts(uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
