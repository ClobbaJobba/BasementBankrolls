-- Chips by colour: in a game with chips, each buy-in and each cash-out can record how many
-- chips of each colour changed hands, not just what they were worth. The app adds them up
-- per colour (chips bought in vs chips cashed out), so a miscount shows up as "2 red too
-- many" rather than a money difference. Amounts are still stored in cents and still have to
-- add up for the session to end; the counts sit alongside them.
--
-- A count is a JSON object keyed by colour, e.g. {"white": 8, "red": 4}. Every key must be
-- one of the session's chip colours, each count a whole number from 0 to 10,000, and the
-- chips must be worth exactly the amount sent. Typed amounts (no counts) still work.

alter table public.buy_ins add column chip_counts jsonb;
comment on column public.buy_ins.chip_counts is
  'How many chips of each colour this buy-in handed out, e.g. {"white": 8, "red": 4}, or null when the amount was typed.';

alter table public.session_players add column cash_out_chips jsonb;
comment on column public.session_players.cash_out_chips is
  'How many chips of each colour the player cashed out with, or null when the amount was typed.';

-- What a chip count is worth in this session's chips, or null if the count doesn't fit them.
create function private.chip_counts_cents(p_settings jsonb, p_counts jsonb)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_key text;
  v_raw jsonb;
  v_count bigint;
  v_value bigint;
  v_total bigint := 0;
begin
  if jsonb_typeof(p_counts) is distinct from 'object'
     or jsonb_typeof(p_settings->'chips') is distinct from 'array'
     or jsonb_array_length(p_settings->'chips') = 0 then
    return null;
  end if;
  for v_key, v_raw in select * from jsonb_each(p_counts) loop
    if jsonb_typeof(v_raw) <> 'number' or (v_raw #>> '{}') !~ '^\d+$' then
      return null;
    end if;
    v_count := (v_raw #>> '{}')::bigint;
    if v_count > 10000 then
      return null;
    end if;
    select (c->>'valueCents')::bigint into v_value
      from jsonb_array_elements(p_settings->'chips') c
     where c->>'color' = v_key;
    if v_value is null then
      return null;
    end if;
    v_total := v_total + v_value * v_count;
  end loop;
  return v_total;
end;
$$;
revoke all on function private.chip_counts_cents(jsonb, jsonb) from public;

-- Checks p_counts against the session's chips and the amount; raises invalid_chips if they don't fit.
create function private.check_chip_counts(p_session public.sessions, p_counts jsonb, p_amount_cents bigint)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_counts is null then
    return;
  end if;
  if private.chip_counts_cents(p_session.settings, p_counts) is distinct from p_amount_cents then
    raise exception 'invalid_chips';
  end if;
end;
$$;
revoke all on function private.check_chip_counts(public.sessions, jsonb, bigint) from public;

-- Buy-ins and cash-outs take the counts as an optional third argument.
drop function public.add_buy_in(uuid, bigint);
create function public.add_buy_in(p_player uuid, p_amount_cents bigint, p_chip_counts jsonb default null)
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
  perform private.check_chip_counts(v_session, p_chip_counts, p_amount_cents);
  insert into public.buy_ins (session_id, player_id, amount_cents, entered_by, approved, chip_counts)
  values (v_session.id, p_player, p_amount_cents, auth.uid(), v_session.owner_id = auth.uid(), p_chip_counts)
  returning * into v_buy_in;
  perform private.after_session_edit(v_session);
  return v_buy_in;
end;
$$;

drop function public.set_cash_out(uuid, bigint);
create function public.set_cash_out(p_player uuid, p_amount_cents bigint, p_chip_counts jsonb default null)
returns public.session_players
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.sessions;
  v_row public.session_players;
  v_is_host boolean;
begin
  perform private.require_user();
  v_session := private.player_session(p_player);
  perform private.check_can_edit_player(v_session, p_player);
  perform private.require_game(v_session, 'poker_cash');
  v_is_host := v_session.owner_id = auth.uid();
  if not v_is_host and (select cash_out_approved from public.session_players where id = p_player) then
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
         cash_out_approved = v_is_host
   where id = p_player
  returning * into v_row;
  perform private.after_session_edit(v_session);
  return v_row;
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['public.add_buy_in(uuid, bigint, jsonb)', 'public.set_cash_out(uuid, bigint, jsonb)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
