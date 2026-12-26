-- Buy-ins paid through Venmo or Zelle (Lucas, 2026-12-26). The app opens Venmo or shows the
-- Zelle details, and the player says they paid. The buy-in counts straight away, but it's
-- unconfirmed (approved = false, paid_by = 'app') until the host has seen the money arrive.
--   * Only the host can confirm one, since the money went to them. A co-host can't.
--   * One that didn't arrive still counts, because the chips were in play: it's owed instead,
--     even in a session that doesn't take credit or past the player's limit.
--   * A session can't end with one unconfirmed, the same as any buy-in waiting for approval.

alter table public.buy_in_payments
  -- Which app, when the player paid from ours. Null for anything else.
  add column via text check (via in ('venmo', 'zelle')),
  -- Said to be sent, but it never arrived, so it's owed.
  add column bounced boolean not null default false,
  add constraint via_needs_app check (via is null or paid_by = 'app' or bounced),
  add constraint bounced_is_owed check (not bounced or paid_by = 'owed');

-- Same as before, except that money that didn't arrive can always be owed, and changing how
-- it was paid forgets which app it was and that it bounced.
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

-- Same as before, plus which app it was paid through. One a co-host adds as paid by app is
-- unconfirmed too: they can't see whether it reached the host.
drop function public.add_buy_in(uuid, bigint, jsonb, text);
create function public.add_buy_in(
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
  if p_paid_by = 'app' and v_session.owner_id is distinct from auth.uid() then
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

-- Same as before, except that a co-host leaves the ones paid by app for the host.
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
     and (v_session.owner_id = auth.uid()
          or not exists (select 1 from public.buy_in_payments p where p.buy_in_id = b.id and p.paid_by = 'app'));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Answers for waiting buy-ins, all of them or none. p_arrived false is only for ones paid by
-- app: they still count, and are owed. Ones somebody already answered are skipped.
create function public.confirm_buy_ins(p_buy_ins uuid[], p_arrived boolean)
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
    v_app := exists (select 1 from public.buy_in_payments where buy_in_id = v_id and paid_by = 'app');
    if (v_app and v_session.owner_id is distinct from auth.uid()) or (not v_app and not p_arrived) then
      raise exception 'not_allowed';
    end if;
    if not p_arrived then
      update public.buy_in_payments set paid_by = 'owed', bounced = true where buy_in_id = v_id;
    end if;
    update public.buy_ins set approved = true, approved_by = auth.uid() where id = v_id;
  end loop;
end;
$$;

-- Those payments went to this host, and nobody else can check them: they answer them before
-- handing over. A group owner or admin can still move the session if the host has gone.
create function private.payments_before_handover()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.owner_id = auth.uid() and new.status = 'live' and exists (
    select 1 from public.buy_ins b join public.buy_in_payments p on p.buy_in_id = b.id
     where b.session_id = new.id and not b.approved and p.paid_by = 'app'
  ) then
    raise exception 'payments_not_confirmed';
  end if;
  return new;
end;
$$;
revoke all on function private.payments_before_handover() from public;
create trigger payments_before_handover
  before update of owner_id on public.sessions
  for each row when (new.owner_id is distinct from old.owner_id)
  execute function private.payments_before_handover();

-- Who sees how to pay someone ------------------------------------------------------------------

-- Whether you're on either side of a bank with someone: they host the live game you're in, or
-- they've bought in at a game you host, until a week after it ends (so you can still pay them out).
create function private.bank_between_us(p_user uuid)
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
       and ((s.owner_id = p_user and sp.user_id = auth.uid() and s.status = 'live')
         or (s.owner_id = auth.uid() and sp.user_id = p_user
             and (s.status = 'live' or s.ended_at > now() - interval '7 days')
             and exists (select 1 from public.buy_ins b where b.player_id = sp.id)))
  );
$$;
revoke all on function private.bank_between_us(uuid) from public;

create or replace function private.can_see_payment_accounts(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user = auth.uid()
      or (not private.blocked_between(auth.uid(), p_user)
          and (private.are_friends(auth.uid(), p_user) or private.debt_between_us(p_user) or private.bank_between_us(p_user)));
$$;

revoke all on function public.add_buy_in(uuid, bigint, jsonb, text, text) from public, anon;
grant execute on function public.add_buy_in(uuid, bigint, jsonb, text, text) to authenticated;
revoke all on function public.confirm_buy_ins(uuid[], boolean) from public, anon;
grant execute on function public.confirm_buy_ins(uuid[], boolean) to authenticated;
