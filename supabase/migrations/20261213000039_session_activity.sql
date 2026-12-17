-- Session activity log (Lucas, 2026-12-17): a poker session's page lists every buy-in,
-- rebuy and cash-out with the time it happened.
--
-- Buy-ins already carry created_at. A cash-out is a number on the player's seat
-- (session_players.cash_out_cents), so this adds the time it was first entered:
-- cash_out_at. A trigger stamps it so every way of writing a cash-out (set_cash_out, the
-- host's edit, a personal log) gets it without each function remembering to.
--
-- Changing the amount later (the host fixing a number) keeps the original time: the log
-- shows when the player cashed out, with the amount that stands now. Cash-outs entered
-- before this migration have no time, and the app lists them without one.

alter table public.session_players add column cash_out_at timestamptz;
comment on column public.session_players.cash_out_at is
  'When the cash-out was first entered (poker). Null if there is none, or it came before times were kept.';

create function private.stamp_cash_out()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.cash_out_cents is null then
    new.cash_out_at := null;
  elsif tg_op = 'INSERT' then
    new.cash_out_at := coalesce(new.cash_out_at, now());
  elsif old.cash_out_cents is null then
    new.cash_out_at := now();
  else
    new.cash_out_at := old.cash_out_at;  -- an edit keeps the original time
  end if;
  return new;
end;
$$;

create trigger session_players_stamp_cash_out
  before insert or update of cash_out_cents, cash_out_at on public.session_players
  for each row execute function private.stamp_cash_out();
