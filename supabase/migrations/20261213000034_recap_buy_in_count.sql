-- Session recap cards (Lucas, 2026-12-17). The card's "Biggest swing" line needs to know how
-- many times each player bought in, so poker's post details gain buyInCount next to the
-- total. Nothing else changes: the card is drawn on the phone from each post's own data.

create or replace function private.profile_detail_poker_cash(p_player uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'buyInCents', coalesce((select sum(amount_cents) from public.buy_ins where player_id = p_player), 0),
    'buyInCount', (select count(*) from public.buy_ins where player_id = p_player),
    'cashOutCents', (select cash_out_cents from public.session_players where id = p_player)
  );
$$;

revoke all on function private.profile_detail_poker_cash(uuid) from public;
