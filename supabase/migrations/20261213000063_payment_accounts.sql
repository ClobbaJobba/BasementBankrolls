-- Ways to pay you (Lucas, 2026-12-26): your Venmo username and the phone or email your bank
-- uses for Zelle. The app only opens Venmo or copies these; it never moves money.
--
-- Seen by you, your friends, and anyone with an unpaid debt between the two of you (either
-- way round), so a player who isn't your friend can still pay you. Never by anyone else, and
-- never across a block.

-- In its own table because everyone signed in can read parts of a profile.
create table public.payment_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  venmo text check (venmo ~ '^[A-Za-z0-9_-]{1,30}$'),
  -- An email, or a US phone number as its 10 digits.
  zelle text check (zelle ~ '^[0-9]{10}$' or (zelle ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and char_length(zelle) <= 254)),
  updated_at timestamptz not null default now()
);
alter table public.payment_accounts enable row level security;

-- Whether money is still owed between you and someone, whoever owes it.
create function private.debt_between_us(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.debts d
      join public.session_players o on o.id = d.debtor_player_id
      left join public.session_players c on c.id = d.creditor_player_id
     where ((o.user_id = auth.uid() and case when d.kind = 'bank' then d.host_id else c.user_id end = p_user)
         or (o.user_id = p_user and case when d.kind = 'bank' then d.host_id else c.user_id end = auth.uid()))
       and private.debt_left(d) > 0
  );
$$;

create function private.can_see_payment_accounts(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user = auth.uid()
      or (not private.blocked_between(auth.uid(), p_user)
          and (private.are_friends(auth.uid(), p_user) or private.debt_between_us(p_user)));
$$;
revoke all on function private.debt_between_us(uuid) from public;
revoke all on function private.can_see_payment_accounts(uuid) from public;
grant execute on function private.can_see_payment_accounts(uuid) to authenticated;

create policy "you, friends and people you owe or are owed by see how to pay you" on public.payment_accounts
  for select to authenticated using (private.can_see_payment_accounts(user_id));
revoke all on public.payment_accounts from anon, authenticated;
grant select on public.payment_accounts to authenticated;
grant all on public.payment_accounts to service_role;

-- Saves both at once. Blank clears one; both blank forgets the row.
create function public.set_payment_accounts(p_venmo text, p_zelle text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := private.require_user();
  v_venmo text := nullif(ltrim(trim(coalesce(p_venmo, '')), '@'), '');
  v_zelle text := nullif(lower(trim(coalesce(p_zelle, ''))), '');
begin
  if v_zelle is not null and position('@' in v_zelle) = 0 then
    v_zelle := regexp_replace(v_zelle, '[\s().+-]', '', 'g');
    v_zelle := regexp_replace(v_zelle, '^1(\d{10})$', '\1');
  end if;
  if v_venmo is not null and v_venmo !~ '^[A-Za-z0-9_-]{1,30}$' then
    raise exception 'invalid_venmo';
  end if;
  if v_zelle is not null and v_zelle !~ '^[0-9]{10}$'
     and (v_zelle !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or char_length(v_zelle) > 254) then
    raise exception 'invalid_zelle';
  end if;
  if v_venmo is null and v_zelle is null then
    delete from public.payment_accounts where user_id = v_me;
    return;
  end if;
  insert into public.payment_accounts (user_id, venmo, zelle) values (v_me, v_venmo, v_zelle)
  on conflict (user_id) do update set venmo = excluded.venmo, zelle = excluded.zelle, updated_at = now();
end;
$$;
revoke all on function public.set_payment_accounts(text, text) from public, anon;
grant execute on function public.set_payment_accounts(text, text) to authenticated;
