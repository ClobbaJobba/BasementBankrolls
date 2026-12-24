-- Which ways of paying a session accepts, and how cash-outs were paid out.
--
-- * settings.payments on a poker session lists what the host accepts: any of cash, app and
--   owed. Left out, it's cash and app: credit is only for sessions whose host turned it on.
--   A buy-in marked any other way is refused. The host can change the list mid-game.
-- * cash_out_payments: how much of a player's payout went by payment app. The rest is cash.

-- Same as before, with payments. They're checked on their own, so the rest of the rules
-- (like "chips and nothing else is a custom game") read as they always have.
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
  if s ? 'payments' then
    if jsonb_typeof(s->'payments') <> 'array' or jsonb_array_length(s->'payments') = 0
       or not s->'payments' <@ '["cash", "app", "owed"]'::jsonb then
      return false;
    end if;
    s := s - 'payments';
  end if;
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

-- Checked where the mark is written, so both add_buy_in and set_buy_in_paid_by follow it.
create function private.check_payment_accepted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_accepted jsonb;
begin
  -- Changing a mark is an insert that turns into an update; the update is what gets checked.
  if tg_op = 'INSERT' and exists (select 1 from public.buy_in_payments where buy_in_id = new.buy_in_id) then
    return new;
  end if;
  -- Settling a debt is always fine, even where only owing is accepted.
  if tg_op = 'UPDATE' and (old.paid_by = 'owed' or old.paid_by = new.paid_by) then
    return new;
  end if;
  select coalesce(settings -> 'payments', '["cash", "app"]'::jsonb) into v_accepted
    from public.sessions where id = new.session_id;
  if not v_accepted ? new.paid_by then
    raise exception 'payment_not_accepted';
  end if;
  return new;
end;
$$;
revoke all on function private.check_payment_accepted() from public;
create trigger check_payment_accepted before insert or update on public.buy_in_payments
  for each row execute function private.check_payment_accepted();

create table public.cash_out_payments (
  player_id uuid primary key references public.session_players (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  app_cents bigint not null check (app_cents >= 0),
  updated_at timestamptz not null default now()
);
comment on table public.cash_out_payments is 'How a player was paid out: app_cents by payment app, the rest in cash. No row means nobody marked it.';
create index cash_out_payments_session_idx on public.cash_out_payments (session_id);
alter table public.cash_out_payments enable row level security;
create policy "the player and the hosts see how a cash-out was paid" on public.cash_out_payments
  for select to authenticated using (private.is_my_seat(player_id) or private.runs_session_id(session_id));
grant select on public.cash_out_payments to authenticated;
grant all on public.cash_out_payments to service_role;
revoke insert, update, delete, truncate, references, trigger on public.cash_out_payments from authenticated;
revoke all on public.cash_out_payments from anon;
alter publication supabase_realtime add table public.cash_out_payments;

-- A mark is about one amount, so changing the cash-out clears it.
create function private.clear_cash_out_paid()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.cash_out_payments where player_id = new.id;
  return null;
end;
$$;
revoke all on function private.clear_cash_out_paid() from public;
create trigger clear_cash_out_paid after update of cash_out_cents on public.session_players
  for each row when (old.cash_out_cents is distinct from new.cash_out_cents)
  execute function private.clear_cash_out_paid();

-- Changes what a live session accepts. Only the host's: letting people play on credit is their call.
create function public.set_session_payments(p_session uuid, p_payments text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_settings jsonb;
begin
  perform private.require_user();
  select * into v_session from public.sessions where id = p_session for update;
  if not found or v_session.owner_id is distinct from (select auth.uid()) then
    raise exception 'not_allowed';
  end if;
  perform private.require_game(v_session, 'poker_cash');
  if v_session.status <> 'live' then
    raise exception 'session_not_live';
  end if;
  v_settings := v_session.settings || jsonb_build_object('payments', to_jsonb(p_payments));
  if not coalesce(private.valid_settings_poker_cash(v_settings), false) then
    raise exception 'invalid_settings';
  end if;
  update public.sessions set settings = v_settings where id = p_session;
end;
$$;
revoke all on function public.set_session_payments(uuid, text[]) from public, anon;
grant execute on function public.set_session_payments(uuid, text[]) to authenticated;

-- Marks how a cash-out was paid (null unmarks it). For whoever may approve that player's numbers.
create function public.set_cash_out_paid(p_player uuid, p_app_cents bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_cash_out bigint;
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
    insert into public.cash_out_payments (player_id, session_id, app_cents) values (p_player, v_session.id, p_app_cents)
    on conflict (player_id) do update set app_cents = excluded.app_cents, updated_at = now();
  end if;
  update public.sessions set status = status where id = v_session.id;
end;
$$;
revoke all on function public.set_cash_out_paid(uuid, bigint) from public, anon;
grant execute on function public.set_cash_out_paid(uuid, bigint) to authenticated;
